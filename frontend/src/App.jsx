import React, { useEffect, useRef, useState } from "react";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Medicines from "./pages/Medicines";
import POS from "./pages/POS";
import SalesHistory from "./pages/SalesHistory";
import Customers from "./pages/Customers";
import Purchases from "./pages/Purchases";
import Reports from "./pages/Reports";
import Accounts from "./pages/Accounts";
import Settings from "./pages/Settings";
import Sidebar from "./components/Sidebar";

export default function App() {
  const [user, setUser] = useState(null);
  const [activeTab, setActiveTab] = useState("dashboard");
  const lastEscapeAt = useRef(0);

  const handleLoginSuccess = (loggedInUser) => {
    setUser(loggedInUser);
    if (loggedInUser.role === "CASHIER") {
      setActiveTab("pos");
    } else {
      setActiveTab("dashboard");
    }
  };

  useEffect(() => {
    const onKeyDown = (e) => {
      if (!user) return;
      if (e.key === "F2") {
        e.preventDefault();
        setActiveTab("pos");
      } else if (e.key === "F3" && ["ADMIN", "PHARMACIST"].includes(user.role)) {
        e.preventDefault();
        setActiveTab("purchases");
      } else if (e.key === "Escape" && !e.repeat) {
        e.preventDefault();
        const now = Date.now();
        if (now - lastEscapeAt.current <= 600) {
          lastEscapeAt.current = 0;
          setActiveTab("dashboard");
        } else {
          lastEscapeAt.current = now;
          if (activeTab === "pos") {
            window.dispatchEvent(new Event("pos:close-invoice"));
          } else {
            setActiveTab("dashboard");
          }
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [user, activeTab]);

  if (!user) {
    return <Login onLoginSuccess={handleLoginSuccess} />;
  }

  const handledTabs = [
    "dashboard",
    "medicines",
    "inventory",
    "pos",
    "sales-history",
    "sales-returns",
    "customers",
    "purchases",
    "expiry",
    "reports",
    "accounts",
    "settings",
  ];

  return (
    <div className="min-h-screen flex bg-slate-50">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        user={user}
        onLogout={() => setUser(null)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 bg-white border-b border-slate-200 px-6 flex items-center justify-between">
          <div className="text-sm font-semibold text-slate-800">
            RAZT MEDICOS &amp; VTTNARY{" "}
            <span className="text-xs font-normal text-slate-400">/ {activeTab}</span>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right">
              <div className="text-xs font-semibold text-slate-800">{user.full_name}</div>
              <div className="text-[10px] font-bold text-teal-700 uppercase">{user.role}</div>
            </div>
            <div className="w-8 h-8 rounded-full bg-slate-900 text-white text-xs font-bold flex items-center justify-center">
              {user.full_name
                .split(" ")
                .map((p) => p[0])
                .slice(0, 2)
                .join("")}
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto">
          {activeTab === "dashboard" && <Dashboard user={user} />}
          {activeTab === "medicines" && <Medicines user={user} />}
          {activeTab === "inventory" && <Medicines user={user} initialView="batches" />}
          {activeTab === "pos" && <POS user={user} />}
          {(activeTab === "sales-history" || activeTab === "sales-returns") && (
            <SalesHistory user={user} />
          )}
          {activeTab === "customers" && <Customers user={user} />}
          {activeTab === "purchases" && <Purchases user={user} />}
          {(activeTab === "expiry" || activeTab === "reports") && (
            <Reports mode={activeTab} />
          )}
          {activeTab === "accounts" && <Accounts user={user} />}
          {activeTab === "settings" && <Settings user={user} />}
          {!handledTabs.includes(activeTab) && (
            <div className="p-6">
              <div className="bg-white border border-slate-200 rounded-xl p-6">
                <h2 className="text-lg font-bold text-slate-900 capitalize">
                  {activeTab.replace("-", " ")} Module
                </h2>
                <p className="text-sm text-slate-500 mt-1">
                  Ready for next phase implementation.
                </p>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}