import React, { useState, useEffect, useCallback } from 'react';
import { api, apiUrl } from './api';
import { Navbar } from './components/Navbar';
import { StudentApp } from './components/StudentApp';
import { OperationsDashboard } from './components/OperationsDashboard';
import type {
  Student,
  DeliverySlot,
  Restaurant,
  Order,
  Batch,
  Rider,
  AnalyticsData,
  McpStatus,
} from './types';

export function App() {
  const [activeExperience, setActiveExperience] = useState<'student' | 'ops'>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('view') === 'ops' ? 'ops' : 'student';
  });

  const handleSwitchExperience = (exp: 'student' | 'ops') => {
    setActiveExperience(exp);
    const url = new URL(window.location.href);
    if (exp === 'ops') {
      url.searchParams.set('view', 'ops');
    } else {
      url.searchParams.delete('view');
    }
    window.history.replaceState({}, '', url.toString());
  };
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  const [students, setStudents] = useState<Student[]>([]);
  const [slots, setSlots] = useState<DeliverySlot[]>([]);
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [riders, setRiders] = useState<Rider[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [mcpStatus, setMcpStatus] = useState<McpStatus | null>(null);

  const fetchAllData = useCallback(async () => {
    try {
      const [s, sl, r, o, b, rd, an, mcp] = await Promise.all([
        api.getStudents(),
        api.getSlots(),
        api.getRestaurants(),
        api.getOrders(),
        api.getBatches(),
        api.getRiders(),
        api.getAnalytics(),
        api.getMcpStatus(),
      ]);
      setStudents(s);
      setSlots(sl);
      setRestaurants(r);
      setOrders(o);
      setBatches(b);
      setRiders(rd);
      setAnalytics(an);
      setMcpStatus(mcp);
      setError(null);
    } catch (err: any) {
      setError(err.message || 'Failed to connect to backend API');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAllData();
  }, [fetchAllData]);

  const handleResetDemo = async () => {
    setResetting(true);
    try {
      await api.resetDemo();
      await fetchAllData();
    } catch (err: any) {
      setError(err.message || 'Failed to reset demo data');
    } finally {
      setResetting(false);
    }
  };

  const handleLogoutMcp = async () => {
    try {
      await api.logoutMcp();
      await fetchAllData();
    } catch (err: any) {
      setError(err.message || 'Failed to disconnect Swiggy MCP');
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F5]">
      <Navbar
        activeExperience={activeExperience}
        onSwitchExperience={handleSwitchExperience}
        onResetDemo={handleResetDemo}
        resetting={resetting}
        mcpStatus={mcpStatus}
        onLogoutMcp={handleLogoutMcp}
      />

      {mcpStatus && !mcpStatus.authenticated && (
        <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 mt-3">
          <div className="bg-amber-50 border border-amber-200 text-amber-900 px-4 py-2.5 rounded-xl text-xs flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>Swiggy Food MCP Authorization Pending:</strong>{' '}
              {mcpStatus.action_required ||
                'Sign in with your Swiggy account (Phone + OTP via OAuth 2.1 PKCE) to enable live restaurant discovery. Currently using simulated campus data.'}
            </span>
            <a
              href={apiUrl('/api/mcp/auth/login')}
              className="px-3 py-1 bg-orange-600 hover:bg-orange-700 text-white rounded-lg font-bold transition-colors"
            >
              Authorize Swiggy MCP
            </a>
          </div>
        </div>
      )}

      {error && (
        <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 mt-4">
          <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-sm flex items-center justify-between">
            <span>
              <strong>Backend Connection Error:</strong> {error}. Make sure the FastAPI server is running on port 8000.
            </span>
            <button
              onClick={fetchAllData}
              className="px-3 py-1 bg-red-600 text-white rounded-lg text-xs font-bold cursor-pointer"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      <main className="flex-1">
        {loading ? (
          <div className="flex items-center justify-center h-64 text-slate-500 text-sm font-medium">
            Loading Swiggy Campus Batches...
          </div>
        ) : activeExperience === 'student' ? (
          <StudentApp
            students={students}
            slots={slots}
            restaurants={restaurants}
            orders={orders}
            onOrderCreated={fetchAllData}
          />
        ) : (
          <OperationsDashboard
            orders={orders}
            batches={batches}
            riders={riders}
            restaurants={restaurants}
            students={students}
            slots={slots}
            analytics={analytics}
            onRefresh={fetchAllData}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white py-4 px-4 text-center text-xs text-slate-500 mt-10">
        Swiggy Campus Batches • Competition Prototype for Swiggy Food for Thought 2.0 • Simulated pricing, campus coordinates &amp; delivery logistics.
      </footer>
    </div>
  );
}

export default App;
