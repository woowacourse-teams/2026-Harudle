#!/usr/bin/env bash
# 등록 캐릭터용 프롬프트를 담은 새 생성 프롬프트 버전을 추가하는 SQL을 출력한다.
#
# 가장 최근 프롬프트 버전의 기존 스토리보드·이미지 화풍 프롬프트와 참조 이미지 키를 그대로 복사하고,
# 등록 캐릭터용 스토리보드와 이미지 화풍 프롬프트만 새로 채운다. 새 버전은 다음 생성 접수부터 쓰인다.
# 이 스크립트는 DB에 접속하지 않는다. 출력 SQL을 검토한 뒤 해당 환경의 psql로 실행한다.
#
# 사용법:
#   deploy/scripts/cast_generation_prompt_sql.sh <등록 캐릭터용 스토리보드 프롬프트 파일> \
#       <등록 캐릭터용 이미지 화풍 프롬프트 파일> > add_cast_prompt.sql
set -euo pipefail

if [[ $# -ne 2 ]]; then
    echo "usage: $0 <cast-storyboard-prompt-file> <cast-image-style-prompt-file>" >&2
    exit 64
fi

storyboard_file=$1
image_style_file=$2

for file in "$storyboard_file" "$image_style_file"; do
    if [[ ! -f "$file" || ! -s "$file" ]]; then
        echo "prompt file is missing or empty: $file" >&2
        exit 66
    fi
done

storyboard_text=$(cat "$storyboard_file")
image_style_text=$(cat "$image_style_file")

# 줄바꿈이나 공백만 있는 파일은 빈 프롬프트가 되므로 SQL을 만들지 않는다.
for text in "$storyboard_text" "$image_style_text"; do
    if [[ -z "${text//[[:space:]]/}" ]]; then
        echo "prompt file has no content" >&2
        exit 65
    fi
done

# 달러 인용 태그가 프롬프트 본문에 나오면 SQL이 깨지므로 본문에 없는 태그를 고른다.
tag="harudle_cast_prompt"
while [[ "$storyboard_text" == *"\$${tag}\$"* || "$image_style_text" == *"\$${tag}\$"* ]]; do
    tag="${tag}_x"
done

cat <<SQL
BEGIN;

INSERT INTO generation_prompts (
    storyboard_prompt_text,
    image_style_prompt_text,
    image_asset_object_key,
    cast_storyboard_prompt_text,
    cast_image_style_prompt_text
)
SELECT
    latest.storyboard_prompt_text,
    latest.image_style_prompt_text,
    latest.image_asset_object_key,
    \$${tag}\$${storyboard_text}\$${tag}\$,
    \$${tag}\$${image_style_text}\$${tag}\$
FROM (
    SELECT storyboard_prompt_text, image_style_prompt_text, image_asset_object_key
    FROM generation_prompts
    ORDER BY id DESC
    LIMIT 1
) latest;

SELECT id,
       created_at,
       md5(storyboard_prompt_text) AS storyboard_md5,
       md5(cast_storyboard_prompt_text) AS cast_storyboard_md5,
       md5(cast_image_style_prompt_text) AS cast_image_style_md5
FROM generation_prompts
ORDER BY id DESC
LIMIT 2;

COMMIT;
SQL
