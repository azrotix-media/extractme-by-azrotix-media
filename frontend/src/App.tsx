import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { ToastProvider } from './components/Toast';
import { BrowserSessionProvider } from './context/BrowserSessionContext';
import { ExtractMeApp } from './pages/ExtractMeApp';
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

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Unexpected rendering error' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#EFEFED] p-6 text-[#121212]">
          <div className="max-w-md rounded-3xl bg-white p-6 shadow-xl">
            <h1 className="text-lg font-bold">Something went wrong</h1>
            <p className="mt-2 text-xs text-zinc-600">{this.state.message}</p>
            <div className="mt-5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-full bg-[#121212] px-4 py-2 text-xs font-semibold text-white"
              >
                Reload App
              </button>
              <button
                type="button"
                onClick={() => {
                  try {
                    indexedDB.deleteDatabase('extractme_session_db');
                  } catch {
                    // Ignore
                  }
                  window.location.reload();
                }}
                className="rounded-full border border-zinc-300 px-4 py-2 text-xs font-semibold"
              >
                Reset Local Session
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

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
    <AppErrorBoundary>
      <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ToastProvider>
          <BrowserSessionProvider>
            <BrowserRouter>
              <Routes>
                {/* Public Home & Corbel Workspace Utility */}
                <Route path="/" element={<LandingPage />} />
                <Route path="/about" element={<Navigate to="/" replace />} />
                <Route path="/workspace" element={<ExtractMeApp initialTab="overview" />} />
                <Route path="/documents" element={<ExtractMeApp initialTab="documents" />} />
                <Route path="/spreadsheet" element={<ExtractMeApp initialTab="results" />} />
                <Route path="/templates" element={<ExtractMeApp initialTab="extraction" />} />
                <Route path="/exports" element={<ExtractMeApp initialTab="downloads" />} />
                <Route path="/models" element={<ExtractMeApp initialTab="downloads" />} />
                <Route path="/downloads" element={<ExtractMeApp initialTab="downloads" />} />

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
    </AppErrorBoundary>
  );
}

export default App;
