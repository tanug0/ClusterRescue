import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { ThemeProvider } from "./context/ThemeContext";
import { AppShell } from "./components/layout/AppShell";
import { LoginPage } from "./pages/LoginPage";
import { RegisterFactoryPage } from "./pages/RegisterFactoryPage";
import { DashboardPage } from "./pages/DashboardPage";
import { InventoryPage } from "./pages/InventoryPage";
import { InventoryUploadPage } from "./pages/InventoryUploadPage";
import { BreakdownsPage } from "./pages/BreakdownsPage";
import { BreakdownDetailPage } from "./pages/BreakdownDetailPage";
import { SourcingQueuePage } from "./pages/SourcingQueuePage";
import { NetworkMapPage } from "./pages/NetworkMapPage";
import { FactoryProfilePage } from "./pages/FactoryProfilePage";
import { AdminPage } from "./pages/AdminPage";
import { RfqQuotationsPage } from "./pages/RfqQuotationsPage";
import { SubscriptionPlansPage } from "./pages/SubscriptionPlansPage";

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen bg-navy-950 flex items-center justify-center text-sm text-slate-400">
        Initializing ClusterRescue console...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
};

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterFactoryPage />} />
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <AppShell />
                </ProtectedRoute>
              }
            >
              <Route index element={<DashboardPage />} />
              <Route path="inventory" element={<InventoryPage />} />
              <Route path="inventory/upload" element={<InventoryUploadPage />} />
              <Route path="breakdowns" element={<BreakdownsPage />} />
              <Route path="breakdowns/:id" element={<BreakdownDetailPage />} />
              <Route path="rfqs" element={<RfqQuotationsPage />} />
              <Route path="sourcing" element={<SourcingQueuePage />} />
              <Route path="map" element={<NetworkMapPage />} />
              <Route path="factory" element={<FactoryProfilePage />} />
              <Route path="plans" element={<SubscriptionPlansPage />} />
              <Route path="admin" element={<AdminPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
