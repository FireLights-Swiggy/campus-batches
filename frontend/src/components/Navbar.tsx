import React from 'react';
import { UtensilsCrossed, LayoutDashboard, RotateCcw, Sparkles, ShieldAlert } from 'lucide-react';
import { apiUrl } from '../api';
import type { McpStatus } from '../types';

interface NavbarProps {
  activeExperience: 'student' | 'ops';
  onSwitchExperience: (exp: 'student' | 'ops') => void;
  onResetDemo: () => void;
  resetting: boolean;
  mcpStatus: McpStatus | null;
  onLogoutMcp: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeExperience,
  onSwitchExperience,
  onResetDemo,
  resetting,
  mcpStatus,
  onLogoutMcp,
}) => {
  return (
    <header className="sticky top-0 z-40 bg-white border-b border-orange-100 shadow-sm">
      {/* Prototype Disclaimer Top Bar */}
      <div className="bg-slate-900 text-slate-100 text-xs py-1.5 px-4">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-3.5 h-3.5 text-orange-400 shrink-0" />
            <span>
              <strong>Swiggy Food for Thought 2.0 Prototype</strong> — Simulated campus logistics &amp; demo data. Not an official Swiggy production service.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${
                mcpStatus?.mcp_configured
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                  : 'bg-amber-500/20 text-amber-200 border border-amber-500/30'
              }`}
              title={mcpStatus?.note || 'MCP Status'}
            >
              <Sparkles className="w-3 h-3" />
              {mcpStatus?.mcp_configured ? 'Swiggy Food MCP: Connected' : 'Data Provider: Simulated Fallback'}
            </span>
            {mcpStatus?.mcp_configured ? (
              <button
                onClick={onLogoutMcp}
                className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-700 hover:bg-slate-600 text-slate-200 transition-colors cursor-pointer"
              >
                Disconnect MCP
              </button>
            ) : (
              <a
                href={apiUrl('/api/mcp/auth/login')}
                title={mcpStatus?.action_required || 'Authorize Swiggy account via OAuth 2.1 + PKCE'}
                className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-orange-600 hover:bg-orange-500 text-white transition-colors"
              >
                Connect Swiggy MCP
              </a>
            )}
          </div>
        </div>
      </div>

      {/* Main Nav */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 min-h-16 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl swiggy-gradient flex items-center justify-center text-white font-extrabold text-lg shadow-sm">
            S
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-slate-900 tracking-tight text-base sm:text-lg">
                SWIGGY CAMPUS BATCHES
              </span>
            </div>
            <p className="text-[11px] text-slate-500 hidden sm:block">
              Pre-order together. Save together. Eat on time.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <div className="bg-slate-100 p-1 rounded-xl flex items-center">
            <button
              onClick={() => onSwitchExperience('student')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                activeExperience === 'student'
                  ? 'bg-white text-orange-600 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UtensilsCrossed className="w-4 h-4" />
              <span>Student App</span>
            </button>
            <button
              onClick={() => onSwitchExperience('ops')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                activeExperience === 'ops'
                  ? 'bg-white text-orange-600 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutDashboard className="w-4 h-4" />
              <span>Operations Dashboard</span>
            </button>
          </div>

          <button
            onClick={onResetDemo}
            disabled={resetting}
            title="Reset database to initial 5 unbatched demo pre-orders"
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-orange-50 hover:border-orange-200 text-slate-700 hover:text-orange-700 text-xs sm:text-sm font-medium transition-colors cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${resetting ? 'animate-spin' : ''}`} />
            <span className="hidden md:inline">{resetting ? 'Resetting...' : 'Reset Demo Data'}</span>
          </button>
        </div>
      </div>
    </header>
  );
};
