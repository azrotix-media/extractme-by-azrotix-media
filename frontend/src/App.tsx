import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { ToastProvider } from './components/Toast';
import { BrowserSessionProvider } from './context/BrowserSessionContext';
import { PublicShellLayout } from './layouts/PublicShellLayout';
import { WorkspacePage } from './pages/public/WorkspacePage';
import { SpreadsheetPage } from './pages/public/SpreadsheetPage';
import { DocumentsPage } from './pages/public/DocumentsPage';
import { TemplatesPage } from './pages/public/TemplatesPage';
import { ExportCenterPage } from './pages/public/ExportCenterPage';
import { ModelsPage } from './pages/public/ModelsPage';
import { DownloadsPage } from './pages/public/DownloadsPage';
import { LandingPage } from './pages/LandingPage';
import { LoginPage, OnboardingPage, RegisterPage } from './pages/AuthPages';
import { AppLayout } from './layouts/AppLayout';
import { OverviewPage } from './pages/OverviewPage';
import { NewExtractionPage } from './pages/NewExtractionPage';
import { DocumentsPage as ServerDocumentsPage } from './pages/DocumentsPage';
import { SpreadsheetWorkspacePage } from './pages/SpreadsheetWorkspacePage';
import { BatchHistoryPage, ReviewQueuePage, TemplatesPage as ServerTemplatesPage, WorkspacesPage } from './pages/WorkspacePages';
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
    return <div className="flex h-screen items-center justify-center text-xs text-[#71717A]">Loading ExtractMe...</div>;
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
        <ToastProvider>
          <BrowserSessionProvider>
            <BrowserRouter>
              <Routes>
                {/* Public Home & Browser-first multi-page utility */}
                <Route path="/" element={<LandingPage />} />
                <Route path="/about" element={<Navigate to="/" replace />} />
                <Route element={<PublicShellLayout />}>
                  <Route path="/workspace" element={<WorkspacePage />} />
                  <Route path="/spreadsheet" element={<SpreadsheetPage />} />
                  <Route path="/documents" element={<DocumentsPage />} />
                  <Route path="/templates" element={<TemplatesPage />} />
                  <Route path="/exports" element={<ExportCenterPage />} />
                  <Route path="/models" element={<ModelsPage />} />
                  <Route path="/downloads" element={<DownloadsPage />} />
                </Route>

                {/* Optional Self-Hosted Server Mode */}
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
                  <Route path="documents" element={<ServerDocumentsPage />} />
                  <Route path="workspaces" element={<WorkspacesPage />} />
                  <Route path="templates" element={<ServerTemplatesPage />} />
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
          </BrowserSessionProvider>
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
