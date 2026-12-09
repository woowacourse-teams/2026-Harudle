#!/usr/bin/env bash
# 산타마을 이벤트 전용. 산타마을 사진 경로에만 하루 만료 규칙을 더하고 버킷의 다른 수명 주기 규칙은 그대로 둔다.
# put-bucket-lifecycle-configuration은 버킷 설정 전체를 바꾸므로 현재 규칙을 읽어 합친 뒤 --apply일 때만 쓴다.

set -Eeuo pipefail

readonly PHOTO_PREFIX='harudle/santa-village-photos/'
readonly RULE_ID='santa-village-photos-expire-1d'

usage() {
  echo "Usage: bash santa_village_photo_lifecycle.sh <bucket> [--apply]" >&2
  exit 1
}

bucket=''
apply=false
for arg in "$@"; do
  case "${arg}" in
    --apply) apply=true ;;
    -*) usage ;;
    *)
      [[ -z "${bucket}" ]] || usage
      bucket="${arg}"
      ;;
  esac
done
[[ -n "${bucket}" ]] || usage

if [[ -z "${PHOTO_PREFIX}" || "${PHOTO_PREFIX}" != *santa-village-photos/ ]]; then
  echo "Refusing to run: the photo prefix must end with santa-village-photos/." >&2
  exit 1
fi

for command in aws jq; do
  command -v "${command}" >/dev/null 2>&1 || {
    echo "${command} is not installed." >&2
    exit 1
  }
done

work_dir="$(mktemp -d)"
trap 'rm -rf "${work_dir}"' EXIT

if ! aws s3api get-bucket-lifecycle-configuration --bucket "${bucket}" --output json \
  > "${work_dir}/current.json" 2> "${work_dir}/get.err"; then
  if ! grep -Fq 'NoSuchLifecycleConfiguration' "${work_dir}/get.err"; then
    cat "${work_dir}/get.err" >&2
    echo "Could not read the current lifecycle configuration. Nothing was changed." >&2
    exit 1
  fi
  printf '{"Rules":[]}\n' > "${work_dir}/current.json"
fi

jq --arg id "${RULE_ID}" --arg prefix "${PHOTO_PREFIX}" '
  {Rules: ([.Rules[]? | select(.ID != $id)] + [{
    ID: $id,
    Status: "Enabled",
    Filter: {Prefix: $prefix},
    Expiration: {Days: 1},
    NoncurrentVersionExpiration: {NoncurrentDays: 1}
  }])}
' "${work_dir}/current.json" > "${work_dir}/merged.json"

# 다른 규칙이 하나라도 달라졌으면 쓰지 않는다.
if ! jq -n --arg id "${RULE_ID}" --slurpfile current "${work_dir}/current.json" \
  --slurpfile merged "${work_dir}/merged.json" -e '
    ([$current[0].Rules[]? | select(.ID != $id)] == [$merged[0].Rules[] | select(.ID != $id)])
    and ([$merged[0].Rules[] | select(.ID == $id)] | length) == 1
  ' > /dev/null; then
  echo "Merged configuration would change other rules. Nothing was changed." >&2
  exit 1
fi

jq . "${work_dir}/merged.json"

if [[ "${apply}" != true ]]; then
  echo "Dry run. Pass --apply to write this configuration to ${bucket}." >&2
  exit 0
fi

put_args=(--bucket "${bucket}" --lifecycle-configuration "file://${work_dir}/merged.json")
transition_default="$(jq -r '.TransitionDefaultMinimumObjectSize // empty' "${work_dir}/current.json")"
if [[ -n "${transition_default}" ]]; then
  put_args+=(--transition-default-minimum-object-size "${transition_default}")
fi
aws s3api put-bucket-lifecycle-configuration "${put_args[@]}"

if ! aws s3api get-bucket-lifecycle-configuration --bucket "${bucket}" --output json \
  | jq -e --arg id "${RULE_ID}" '[.Rules[] | select(.ID == $id)] | length == 1' > /dev/null; then
  echo "Applied, but the ${RULE_ID} rule was not found when reading back." >&2
  exit 1
fi
echo "Applied ${RULE_ID} to ${bucket}." >&2
