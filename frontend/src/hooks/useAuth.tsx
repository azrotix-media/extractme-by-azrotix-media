import React, { createContext, useContext, useEffect, useState } from 'react';
import { api } from '../services/api';
import type { SystemCapabilities, User, Workspace } from '../types';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  workspaces: Workspace[];
  activeWorkspace: Workspace | null;
  setActiveWorkspace: (ws: Workspace) => void;
  refreshAuth: () => Promise<void>;
  refreshWorkspaces: () => Promise<void>;
  logout: () => Promise<void>;
  darkMode: boolean;
  toggleDarkMode: () => void;
  capabilities: SystemCapabilities | null;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspace, setActiveWorkspaceState] = useState<Workspace | null>(null);
  const [capabilities, setCapabilities] = useState<SystemCapabilities | null>(null);
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('extractme_theme') === 'dark');

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      localStorage.setItem('extractme_theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('extractme_theme', 'light');
    }
  }, [darkMode]);

  const refreshWorkspaces = async () => {
    try {
      const res = await api.listWorkspaces();
      setWorkspaces(res.workspaces);
      const savedId = localStorage.getItem('extractme_active_ws');
      const found = res.workspaces.find((w) => w.id === savedId) || res.workspaces[0] || null;
      setActiveWorkspaceState(found);
      if (found) localStorage.setItem('extractme_active_ws', found.id);
    } catch {
      setWorkspaces([]);
    }
  };

  const refreshAuth = async () => {
    try {
      const res = await api.me();
      setUser(res.user);
      await refreshWorkspaces();
    } catch {
      setUser(null);
      setWorkspaces([]);
      setActiveWorkspaceState(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshAuth();
    api.capabilities().then(setCapabilities).catch(() => null);
  }, []);

  const setActiveWorkspace = (ws: Workspace) => {
    setActiveWorkspaceState(ws);
    localStorage.setItem('extractme_active_ws', ws.id);
  };

  const logout = async () => {
    await api.logout();
    setUser(null);
    setWorkspaces([]);
    setActiveWorkspaceState(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        workspaces,
        activeWorkspace,
        setActiveWorkspace,
        refreshAuth,
        refreshWorkspaces,
        logout,
        darkMode,
        toggleDarkMode: () => setDarkMode((d) => !d),
        capabilities,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
