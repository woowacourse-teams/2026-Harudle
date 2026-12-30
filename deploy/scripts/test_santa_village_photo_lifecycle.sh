#!/usr/bin/env bash
# 산타마을 이벤트 전용. 이벤트가 끝나면 santa_village_photo_lifecycle.sh와 함께 지운다.

set -Eeuo pipefail

readonly SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
readonly SCRIPT="${SCRIPT_DIR}/santa_village_photo_lifecycle.sh"
readonly TEST_DIR="$(mktemp -d)"
trap 'rm -rf "${TEST_DIR}"' EXIT
export LIFECYCLE_TEST_DIR="${TEST_DIR}"
mkdir -p "${TEST_DIR}/bin"

cat > "${TEST_DIR}/bin/aws" <<'SH'
#!/usr/bin/env bash
set -Eeuo pipefail
state="${LIFECYCLE_TEST_DIR}/bucket.json"
case "$2" in
  get-bucket-lifecycle-configuration)
    if [[ -n "${LIFECYCLE_TEST_GET_ERROR:-}" ]]; then
      printf 'An error occurred (%s) when calling the GetBucketLifecycleConfiguration operation\n' \
        "${LIFECYCLE_TEST_GET_ERROR}" >&2
      exit 254
    fi
    if [[ ! -f "${state}" ]]; then
      echo 'An error occurred (NoSuchLifecycleConfiguration) when calling the GetBucketLifecycleConfiguration operation: The lifecycle configuration does not exist' >&2
      exit 254
    fi
    cat "${state}"
    ;;
  put-bucket-lifecycle-configuration)
    printf '%s\n' "$@" > "${LIFECYCLE_TEST_DIR}/put.args"
    shift 2
    while [[ "$#" -gt 0 ]]; do
      case "$1" in
        --lifecycle-configuration) cp "${2#file://}" "${LIFECYCLE_TEST_DIR}/put.json" ;;
      esac
      shift 2
    done
    cp "${LIFECYCLE_TEST_DIR}/put.json" "${state}"
    ;;
  *) exit 1 ;;
esac
SH
chmod +x "${TEST_DIR}/bin/aws"
export PATH="${TEST_DIR}/bin:${PATH}"

fail() {
  echo "FAIL: $1" >&2
  exit 1
}

cat > "${TEST_DIR}/existing.json" <<'JSON'
{
  "TransitionDefaultMinimumObjectSize": "varies_by_storage_class",
  "Rules": [
    {"ID": "other-team-archive", "Filter": {"And": {"Prefix": "other-team/", "Tags": [{"Key": "keep", "Value": "1"}]}},
     "Status": "Enabled", "Transitions": [{"Days": 30, "StorageClass": "INTELLIGENT_TIERING"}]},
    {"ID": "abort-multipart", "Filter": {}, "Status": "Enabled",
     "AbortIncompleteMultipartUpload": {"DaysAfterInitiation": 7}},
    {"Prefix": "legacy/", "Status": "Disabled", "Expiration": {"Days": 365}}
  ]
}
JSON
cp "${TEST_DIR}/existing.json" "${TEST_DIR}/bucket.json"

other_rules() {
  jq -c '[.Rules[] | select(.ID != "santa-village-photos-expire-1d")]' "$1"
}

photo_rule() {
  jq -c '[.Rules[] | select(.ID == "santa-village-photos-expire-1d")]' "$1"
}

readonly EXPECTED_RULE='[{"ID":"santa-village-photos-expire-1d","Status":"Enabled","Filter":{"Prefix":"harudle/santa-village-photos/"},"Expiration":{"Days":1},"NoncurrentVersionExpiration":{"NoncurrentDays":1}}]'

bash "${SCRIPT}" test-bucket > "${TEST_DIR}/dry.json" 2> "${TEST_DIR}/dry.err"
[[ ! -f "${TEST_DIR}/put.args" ]] || fail 'Dry run called put-bucket-lifecycle-configuration.'
cmp -s "${TEST_DIR}/existing.json" "${TEST_DIR}/bucket.json" || fail 'Dry run changed the bucket.'
[[ "$(other_rules "${TEST_DIR}/dry.json")" == "$(other_rules "${TEST_DIR}/existing.json")" ]] ||
  fail 'Dry run output changed other rules.'
[[ "$(photo_rule "${TEST_DIR}/dry.json")" == "${EXPECTED_RULE}" ]] || fail 'Dry run output lacks the photo rule.'
grep -Fq 'Dry run' "${TEST_DIR}/dry.err" || fail 'Dry run was not announced.'
echo 'PASS: 기본 실행은 합친 설정만 출력하고 쓰지 않음'

bash "${SCRIPT}" test-bucket --apply > "${TEST_DIR}/apply.json" 2> "${TEST_DIR}/apply.err"
[[ -f "${TEST_DIR}/put.args" ]] || fail '--apply did not call put-bucket-lifecycle-configuration.'
grep -Fxq 'test-bucket' "${TEST_DIR}/put.args" || fail 'put targeted another bucket.'
grep -Fxq -- '--transition-default-minimum-object-size' "${TEST_DIR}/put.args" &&
  grep -Fxq 'varies_by_storage_class' "${TEST_DIR}/put.args" ||
  fail 'TransitionDefaultMinimumObjectSize was not carried over.'
[[ "$(other_rules "${TEST_DIR}/bucket.json")" == "$(other_rules "${TEST_DIR}/existing.json")" ]] ||
  fail 'Applied configuration changed other rules.'
[[ "$(jq '.Rules | length' "${TEST_DIR}/bucket.json")" == 4 ]] || fail 'Applied configuration has the wrong rule count.'
[[ "$(photo_rule "${TEST_DIR}/bucket.json")" == "${EXPECTED_RULE}" ]] || fail 'Applied configuration lacks the photo rule.'
cmp -s "${TEST_DIR}/apply.json" "${TEST_DIR}/dry.json" || fail 'Applied configuration differs from the dry run.'
echo 'PASS: --apply는 다른 규칙을 그대로 두고 사진 규칙 하나만 더함'

cp "${TEST_DIR}/bucket.json" "${TEST_DIR}/first-apply.json"
bash "${SCRIPT}" test-bucket --apply > /dev/null 2>&1
cmp -s "${TEST_DIR}/first-apply.json" "${TEST_DIR}/bucket.json" || fail 'Re-running --apply changed the configuration.'
echo 'PASS: 다시 실행해도 같은 설정'

jq '.Rules |= map(if .ID == "santa-village-photos-expire-1d" then .Expiration.Days = 30 else . end)' \
  "${TEST_DIR}/first-apply.json" > "${TEST_DIR}/bucket.json"
bash "${SCRIPT}" test-bucket --apply > /dev/null 2>&1
cmp -s "${TEST_DIR}/first-apply.json" "${TEST_DIR}/bucket.json" || fail 'A changed photo rule was not replaced.'
echo 'PASS: 같은 ID의 규칙만 바꿔 씀'

rm -f "${TEST_DIR}/bucket.json" "${TEST_DIR}/put.args"
bash "${SCRIPT}" test-bucket --apply > /dev/null 2>&1
[[ "$(jq -c '.Rules' "${TEST_DIR}/bucket.json")" == "${EXPECTED_RULE}" ]] ||
  fail 'A bucket without lifecycle configuration did not get exactly the photo rule.'
grep -Fxq -- '--transition-default-minimum-object-size' "${TEST_DIR}/put.args" &&
  fail 'An absent TransitionDefaultMinimumObjectSize was invented.'
echo 'PASS: 수명 주기 설정이 없는 버킷에는 사진 규칙 하나만 만듦'

cp "${TEST_DIR}/existing.json" "${TEST_DIR}/bucket.json"
rm -f "${TEST_DIR}/put.args"
if LIFECYCLE_TEST_GET_ERROR=AccessDenied bash "${SCRIPT}" test-bucket --apply > /dev/null 2> "${TEST_DIR}/denied.err"; then
  fail 'A read failure was ignored.'
fi
[[ ! -f "${TEST_DIR}/put.args" ]] || fail 'A read failure still called put.'
grep -Fq 'AccessDenied' "${TEST_DIR}/denied.err" || fail 'The read failure was hidden.'
echo 'PASS: 현재 설정을 읽지 못하면 쓰지 않음'

for prefix in '' 'harudle/' 'harudle/santa-village-photos'; do
  sed "s|^readonly PHOTO_PREFIX=.*|readonly PHOTO_PREFIX='${prefix}'|" "${SCRIPT}" > "${TEST_DIR}/broken.sh"
  if bash "${TEST_DIR}/broken.sh" test-bucket --apply > /dev/null 2>&1; then
    fail "Prefix '${prefix}' was accepted."
  fi
  [[ ! -f "${TEST_DIR}/put.args" ]] || fail "Prefix '${prefix}' still called put."
done
echo 'PASS: 사진 경로 상수가 비었거나 다르면 실행하지 않음'

if bash "${SCRIPT}" > /dev/null 2>&1 || bash "${SCRIPT}" a b > /dev/null 2>&1 ||
  bash "${SCRIPT}" test-bucket --force > /dev/null 2>&1; then
  fail 'Invalid arguments were accepted.'
fi
echo 'PASS: 잘못된 인자 거절'

echo 'Santa village photo lifecycle: 8 tests passed.'
