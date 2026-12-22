import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { LandingPage } from './pages/LandingPage';
import { PublicWorkspacePage } from './pages/PublicWorkspacePage';
import { LoginPage, OnboardingPage, RegisterPage } from './pages/AuthPages';
import { AppLayout } from './layouts/AppLayout';
import { OverviewPage } from './pages/OverviewPage';
import { NewExtractionPage } from './pages/NewExtractionPage';
import { DocumentsPage } from './pages/DocumentsPage';
import { SpreadsheetWorkspacePage } from './pages/SpreadsheetWorkspacePage';
import { BatchHistoryPage, ReviewQueuePage, TemplatesPage, WorkspacesPage } from './pages/WorkspacePages';
import { AdminPage, AnalyticsPage, ApiAccessPage, SettingsPage } from './pages/SystemPages';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) {
    return <div className="flex h-screen items-center justify-center text-xs text-[#71717A]">Loading DocGrid...</div>;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
};

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<PublicWorkspacePage />} />
            <Route path="/about" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route
              path="/onboarding"
              element={
                <ProtectedRoute>
                  <OnboardingPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app"
              element={
                <ProtectedRoute>
                  <AppLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<OverviewPage />} />
              <Route path="new-extraction" element={<NewExtractionPage />} />
              <Route path="documents" element={<DocumentsPage />} />
              <Route path="workspaces" element={<WorkspacesPage />} />
              <Route path="templates" element={<TemplatesPage />} />
              <Route path="batches" element={<BatchHistoryPage />} />
              <Route path="review-queue" element={<ReviewQueuePage />} />
              <Route path="spreadsheet/:batchId" element={<SpreadsheetWorkspacePage />} />
              <Route path="analytics" element={<AnalyticsPage />} />
              <Route path="api-access" element={<ApiAccessPage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="admin" element={<AdminPage />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
