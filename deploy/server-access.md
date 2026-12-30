# 하루들 서버 접속

Dev와 Prod의 앱 서버와 DB 서버에는 [서울 리전의 AWS Session Manager](https://ap-northeast-2.console.aws.amazon.com/systems-manager/session-manager/sessions?region=ap-northeast-2)로 접속한다.
기본 접속에는 SSH 개인 키나 접속자 공인 IP 등록이 필요 없다.

## 접속할 서버 선택

아래 ID는 [2026-12-29 접속 점검](operations-history.md#2026-12-29-aws-계정-이전-후-접속-확인)에서 확인했다.
서버를 교체하면 ID가 바뀔 수 있다. AWS에 표시된 이름이나 ID가 다르면 작업 전에 변경 이력을 확인한다.

| 환경 | 대상 | EC2 이름 | 인스턴스 ID |
| --- | --- | --- | --- |
| Dev | 앱 | `harudle-dev` | `i-07100d90617858712` |
| Dev | DB | `harudle-dev-db` | `i-042abf9ad33d35ace` |
| Prod | 앱 | `harudle-prod` | `i-090e4218a849dcfbb` |
| Prod | DB | `harudle-prod-db` | `i-095fe1ce179e017bb` |

## AWS 콘솔에서 접속하기

1. 하루들의 새 AWS 계정에 본인의 IAM 사용자로 로그인하고 다중 인증(MFA)을 마친다.
2. 서울 리전(`ap-northeast-2`)의 Session Manager에서 **세션 시작**을 선택한다.
3. 대상 목록에서 위 표의 환경, 서버 이름과 ID를 대조한다. 원하는 서버를 선택하고 **세션 시작**을 누른다.
4. 열린 터미널에서 아래 두 명령을 실행한다. 첫 번째 명령의 결과가 선택한 ID와 일치하는지 확인한다.
   두 번째 명령은 접속한 사용자 이름을 보여 준다. 점검 당시 기본 사용자는 `ssm-user`였다.

   ```sh
   cat /var/lib/cloud/data/instance-id
   id -un
   ```

5. 작업을 마치면 콘솔에서 **세션 종료**를 누른다. [세션 목록](https://ap-northeast-2.console.aws.amazon.com/systems-manager/session-manager/sessions?region=ap-northeast-2)에서 해당 세션이 종료됐는지 확인한다.

DB 서버를 선택하면 서버의 터미널이 열린다. PostgreSQL에 로그인하려면 별도의 DB 인증이 필요하다.
예전 RDS 주소나 DB 공인 IP를 접속 대상으로 사용하지 않는다.

## 로컬 터미널에서 접속하기

AWS CLI와 Session Manager 플러그인이 설치돼 있다면 같은 서버에 터미널로 접속할 수 있다.
다음은 Dev 앱 예시다. `PROFILE_NAME`을 다중 인증을 마친 본인의 AWS 프로필 이름으로 바꾼다.
다른 서버에 접속할 때는 `--target` 뒤에 위 표에서 확인한 서버 ID를 넣는다.

```sh
aws ssm start-session --region ap-northeast-2 --profile PROFILE_NAME --target i-07100d90617858712
```

접속 후에는 콘솔과 같은 방법으로 서버 ID를 확인한다. 작업이 끝나면 `exit`로 나간다.
세션이 남아 있으면 [AWS의 세션 종료 안내](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-sessions-end.html)에 따라 본인이 연 세션을 종료한다.

## SSH 클라이언트가 필요할 때

다음은 Bash에서 Dev 앱에 접속하는 예시다. `PROFILE_NAME`은 다중 인증을 마친 본인의 AWS 프로필로 바꾼다.
`key`에는 본인의 개인 키 경로를 지정한다. 같은 경로에 `.pub`을 붙인 파일이 공개 키다.
다른 서버에 접속할 때는 위 표에서 해당 서버의 ID를 찾아 `instance_id`를 바꾼다.

처음 접속할 때는 먼저 대상 서버의 Session Manager 셸에서 `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`로
서버의 키 지문을 확인한다. SSH가 표시하는 ED25519 지문이 이 값과 일치할 때만 연결을 승인한다.

아래 명령은 [EC2 Instance Connect](https://docs.aws.amazon.com/cli/latest/reference/ec2-instance-connect/send-ssh-public-key.html)로
공개 키를 보낸 뒤 [Session Manager를 통한 SSH](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-getting-started-enable-ssh-connections.html)를 시작한다.
두 단계에서 같은 프로필과 리전, 서버 ID를 사용한다. 공개 키의 유효 시간은 60초다.

```bash
profile=PROFILE_NAME
region=ap-northeast-2
instance_id=i-07100d90617858712
key="$HOME/.ssh/id_ed25519"

aws ec2-instance-connect send-ssh-public-key --no-cli-pager \
  --profile "$profile" --region "$region" --instance-id "$instance_id" \
  --instance-os-user ec2-user --ssh-public-key "file://$key.pub" &&
ssh -i "$key" -o IdentitiesOnly=yes \
  -o "ProxyCommand=aws ssm start-session --profile '$profile' --region '$region' --target %h --document-name AWS-StartSSHSession --parameters portNumber=%p" \
  "ec2-user@$instance_id"
```

## 접속이 안 될 때

- **서버가 보이지 않거나 권한 오류가 나면** 계정과 리전, 다중 인증 상태를 확인한다.
  팀 접속 권한은 개인 IAM 사용자의 `harudle-dev-session` 또는 `harudle-prod-session` 그룹에 연결돼 있다.
  역할을 전환했다면 개인 사용자로 돌아가 해당 환경의 권한을 확인한다.
- **이전 SSH 별칭으로 접속이 안 되면** 저장된 주소와 `ubuntu` 계정이 이전 서버용인지 확인한다.
