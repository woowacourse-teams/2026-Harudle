import { css } from '@emotion/react';
import { useState } from 'react';
import { Route, Routes } from 'react-router';

import AgreementRoute from './AgreementRoute';
import CanonicalLink from './CanonicalLink';
import PublicFeedRoute from './PublicFeedRoute';
import AccountPage from './pages/account/AccountPage';
import AdminGuard from './pages/admin/AdminGuard';
import AlbumPage from './pages/album/AlbumPage/AlbumPage';
import BlockedUsersPage from './pages/blocked-users/BlockedUsersPage';
import CampusConnectPage from './pages/campus-connect/CampusConnectPage';
import CharacterEditPage from './pages/character-edit/CharacterEditPage';
import CharacterListPage from './pages/character-list/CharacterListPage';
import ConsentPage from './pages/consent/ConsentPage';
import DiaryDetailPage from './pages/diary-detail/DiaryDetailPage';
import DiaryWritePage from './pages/diary-write/DiaryWritePage';
import FeedDetailPage from './pages/feed-detail/FeedDetailPage';
import FeedPostPage from './pages/feed-post/FeedPostPage';
import FeedPage from './pages/feed/FeedPage';
import LandingRoutes from './pages/landing/LandingRoutes';
import LegalDocumentPage from './pages/legal/LegalDocumentPage';
import AuthCallbackPage from './pages/login/AuthCallbackPage';
import LoginPage from './pages/login/LoginPage';
import NotFoundPage from './pages/not-found/NotFoundPage';
import SettingPage from './pages/setting/SettingPage';
import type { NativePushControls } from './domain/push/NativePushRegistration';
import WithdrawalCallbackPage from './pages/withdrawal/WithdrawalCallbackPage';

const App = () => {
  const [push, setPush] = useState<NativePushControls | null>(null);
  return (
    <div css={appStyle}>
      <CanonicalLink />

      <Routes>
        {/* 약관 검사 없이 접근하는 로그인·문서·동의 화면 */}
        <Route path="/landing/*" element={<LandingRoutes />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/auth/callback" element={<AuthCallbackPage />} />
        <Route
          path="/withdrawal/callback"
          element={<WithdrawalCallbackPage />}
        />
        <Route
          path="/legal/terms/:version?"
          element={<LegalDocumentPage type="TERMS" />}
        />
        <Route
          path="/legal/privacy/:version?"
          element={<LegalDocumentPage type="PRIVACY" />}
        />
        <Route path="/consent" element={<ConsentPage />} />

        {/* 모든 서비스 화면은 세션 복원 후 약관 동의를 확인한다. */}
        <Route element={<PublicFeedRoute onPushChange={setPush} />}>
          <Route path="/campus/connect" element={<CampusConnectPage />} />
          <Route element={<AgreementRoute />}>
            <Route path="/" element={<FeedPage />} />
            <Route path="/feeds/:feedId" element={<FeedDetailPage />} />
            <Route path="/album" element={<AlbumPage />} />
            <Route path="/diary-write" element={<DiaryWritePage />} />
            <Route path="/diary/:diaryId" element={<DiaryDetailPage />} />
            <Route
              path="/diary/:diaryId/feed-post"
              element={<FeedPostPage />}
            />
            <Route path="/setting" element={<SettingPage push={push} />} />
            <Route path="/setting/account" element={<AccountPage />} />
            <Route
              path="/setting/blocked-users"
              element={<BlockedUsersPage />}
            />
            <Route path="/setting/characters" element={<CharacterListPage />} />
            <Route
              path="/setting/characters/new"
              element={<CharacterEditPage />}
            />
            <Route
              path="/setting/characters/:characterId"
              element={<CharacterEditPage />}
            />
            <Route path="/admin/*" element={<AdminGuard />} />
          </Route>
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </div>
  );
};

export default App;

const appStyle = css`
  width: 100%;
  max-width: 430px;
  height: 100%;
  margin: 0 auto;
`;
