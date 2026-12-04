import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import "./pages/admin.css";
import "./pages/publish.css";
import "./pages/ballot.css";
import "./pages/humancheck.css";
import "./pages/iam-smart.css";
import "./pages/profile.css";
import "./pages/register.css";
import "./pages/review.css";
import { AccessibilityPage } from "./pages/AccessibilityPage";
import { AdminRecordsPage } from "./pages/AdminAuditPages";
import { AdminElectionEditPage, AdminElectionListPage } from "./pages/AdminElectionPages";
import { AdminNoticeEditPage, AdminNoticeListPage } from "./pages/AdminNoticePages";
import { AdminAccountsPage, AdminUserDetailPage, AdminUserListPage } from "./pages/AdminUserPages";
import { PublishPage } from "./pages/PublishPage";
import { BallotsPage } from "./pages/BallotsPage";import { BallotPage, MyChoicePage } from "./pages/BallotPages";
import { CheckPage, PublishCheckPage } from "./pages/CheckPages";
import { HomePage } from "./pages/HomePage";
import { HumanCheckPage } from "./pages/HumanCheckPage";
import { MessagesPage } from "./pages/MessagesPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { NoticeListPage, NoticePage, PollListPage, PollPage, UpdateListPage, UpdatePage } from "./pages/ReadingPages";
import { IamBindPage } from "./pages/IamBindPage";
import { IamConfirmPage, IamProfilePage, IamSmartPage } from "./pages/IamSmartPages";
import { AdminSignInPage, DeskPage, ResetPasswordPage, SignInPage, VerifySignInPage } from "./pages/SignInPages";
import { AddressChangePage, NameChangePage, ProfilePage } from "./pages/ProfilePages";
import { RegisterPage } from "./pages/RegisterPage";
import { ReviewDetailPage, ReviewKindPage, ReviewQueuePage } from "./pages/ReviewPages";
import { CandidacyPage } from "./pages/CandidacyPage";
import { Shell } from "./shell/Shell";

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="iam-smart/confirm" element={<IamConfirmPage />} />
        <Route path="iam-smart/bind" element={<IamBindPage />} />
        <Route element={<Shell />}>
          <Route index element={<HomePage />} />
          <Route path="accessibility" element={<AccessibilityPage />} />
          <Route path="announcements" element={<NoticeListPage />} />
          <Route path="announcements/:id" element={<NoticePage />} />
          <Route path="updates" element={<UpdateListPage />} />
          <Route path="updates/:id" element={<UpdatePage />} />
          <Route path="polls" element={<PollListPage />} />
          <Route path="polls/:id" element={<PollPage />} />
          <Route path="polls/:id/verify" element={<HumanCheckPage />} />
          <Route path="polls/:id/vote" element={<BallotPage />} />
          <Route path="polls/:id/my-choice" element={<MyChoicePage />} />
          <Route path="messages" element={<MessagesPage />} />
          <Route path="register" element={<RegisterPage />} />
          <Route path="sign-in" element={<SignInPage />} />
          <Route path="iam-smart" element={<IamSmartPage />} />
          <Route path="iam-smart/profile" element={<IamProfilePage />} />
          <Route path="sign-in/verify" element={<VerifySignInPage />} />
          <Route path="reset-password" element={<ResetPasswordPage />} />
          <Route path="admin/sign-in" element={<AdminSignInPage />} />
          <Route path="admin/users" element={<AdminUserListPage />} />
        <Route path="admin/users/:id" element={<AdminUserDetailPage />} />
          <Route path="admin/accounts" element={<AdminAccountsPage />} />
          <Route path="admin/records" element={<AdminRecordsPage />} />
          <Route path="admin/reviews" element={<ReviewQueuePage />} />
          <Route path="admin/elections" element={<AdminElectionListPage />} />
          <Route path="admin/elections/:id" element={<AdminElectionEditPage />} />
          <Route path="admin/notices" element={<AdminNoticeListPage />} />
          <Route path="admin/notices/:id" element={<AdminNoticeEditPage />} />
        <Route path="publish" element={<PublishPage />} />
        <Route path="reviews" element={<ReviewQueuePage />} />
        <Route path="reviews/:kind" element={<ReviewKindPage />} />
        <Route path="reviews/:kind/:id" element={<ReviewDetailPage />} />
        <Route path="polls/:id/candidacy" element={<CandidacyPage />} />
          <Route path="admin/registration-check" element={<PublishCheckPage />} />
          <Route path="ballots" element={<BallotsPage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="profile/name" element={<NameChangePage />} />
          <Route path="profile/address" element={<AddressChangePage />} />
          <Route path="check" element={<CheckPage />} />
          <Route path="registration-check" element={<Navigate to="/check" replace />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
