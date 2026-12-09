import {
  acceptTerms,
  getAgreementStatus,
} from '../../../domain/legal/agreements';
import { RequestError } from '../../../shared/api';

export const isTermsRequired = (error: unknown): boolean =>
  error instanceof RequestError &&
  error.problem.code === 'TERMS_ACCEPTANCE_REQUIRED';

// 산타마을 가입 창의 "약관에 동의하고 계속하기"로 받은 동의를 기존 동의 API에 남긴다.
// 서버가 요구하는 필수 문서(이용약관, 개인정보처리방침)만 수락한다.
export const acceptRequiredTerms = async (
  signal?: AbortSignal,
): Promise<void> => {
  const status = await getAgreementStatus({ signal });
  if (!status.requiresAcceptance) return;
  await acceptTerms(
    {
      termsVersion: status.terms.version,
      termsContentHash: status.terms.contentHash,
      privacyNoticeVersion: status.privacyNotice.version,
      privacyNoticeContentHash: status.privacyNotice.contentHash,
      accepted: true,
      ageConfirmed: true,
    },
    { signal },
  );
};
