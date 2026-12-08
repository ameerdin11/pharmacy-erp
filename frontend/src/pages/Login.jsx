import React, { useState } from "react";
import { ShieldCheck, Lock, User, LogIn, AlertCircle } from "lucide-react";

const API_BASE = "http://localhost:8000";

const DEMO_USERS = [
    { label: "Admin", username: "admin", password: "Admin@123" },
    { label: "Pharmacist", username: "pharmacist", password: "Pharma@123" },
    { label: "Cashier", username: "cashier", password: "Cashier@123" },
];

export default function Login({ onLoginSuccess }) {
    const [username, setUsername] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError("");
        setLoading(true);

        try {
            const res = await fetch(`${API_BASE}/api/auth/login`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ username, password }),
            });
            const data = await res.json();

            if (!res.ok) {
                setError(data.detail || "Login failed");
            } else {
                onLoginSuccess(data);
            }
        } catch {
            setError("Backend server is not reachable on port 8000.");
        } finally {
            setLoading(false);
        }
    };

    const fillDemo = (user) => {
        setUsername(user.username);
        setPassword(user.password);
        setError("");
    };

    return (
        <div className="min-h-screen flex bg-slate-100">
            {/* Left Brand Panel */}
            <div className="hidden lg:flex lg:w-1/2 bg-gradient-to-br from-slate-950 via-slate-900 to-teal-950 text-white p-12 flex-col justify-between">
                <div>
                    <div className="inline-flex items-center gap-3 bg-teal-500/15 border border-teal-400/30 px-4 py-2 rounded-xl">
                        <ShieldCheck className="w-6 h-6 text-teal-400" />
                        <span className="font-semibold tracking-wide text-teal-200">
                            PHARMACY ERP & POS
                        </span>
                    </div>

                    <h1 className="mt-8 text-4xl font-bold leading-tight">
                        Pharmacy Management System
                    </h1>
                    <p className="mt-4 text-slate-300 text-base leading-relaxed max-w-md">
                        Offline desktop ERP & POS for retail pharmacies. Batch & expiry control with FEFO,
                        purchases, customer credit (udhaar), receipts, ledgers, and financial reports.
                    </p>

                    <div className="mt-8 flex flex-wrap gap-2 text-xs font-medium">
                        {["FEFO Batches", "Expiry Blocking", "58/80mm Receipts", "Profit & Loss", "Offline SQLite"].map(
                            (badge) => (
                                <span
                                    key={badge}
                                    className="px-3 py-1.5 rounded-full bg-white/10 text-slate-200 border border-white/10"
                                >
                                    {badge}
                                </span>
                            )
                        )}
                    </div>
                </div>

                <div className="text-xs text-slate-400">
                    Offline Desktop Edition • Local SQLite Storage
                </div>
            </div>

            {/* Right Login Form */}
            <div className="w-full lg:w-1/2 flex items-center justify-center p-6 sm:p-10">
                <div className="w-full max-w-md bg-white rounded-2xl shadow-sm border border-slate-200 p-8">
                    <div className="text-center mb-6">
                        <div className="w-12 h-12 rounded-xl bg-slate-900 text-teal-400 flex items-center justify-center mx-auto mb-3">
                            <ShieldCheck className="w-6 h-6" />
                        </div>
                        <h2 className="text-xl font-bold text-slate-900">RAZT MEDICOS &amp; VTTNARY</h2>
                        <p className="text-xs text-slate-500 mt-1">Sign in to continue</p>
                    </div>

                    {error && (
                        <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
                            <AlertCircle className="w-4 h-4 shrink-0" />
                            <span>{error}</span>
                        </div>
                    )}

                    <form onSubmit={handleSubmit} className="space-y-4">
                        <div>
                            <label className="block text-xs font-semibold text-slate-600 mb-1">
                                Username
                            </label>
                            <div className="relative">
                                <User className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                                <input
                                    type="text"
                                    value={username}
                                    onChange={(e) => setUsername(e.target.value)}
                                    placeholder="Enter username"
                                    required
                                    className="w-full pl-10 pr-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                                />
                            </div>
                        </div>

                        <div>
                            <label className="block text-xs font-semibold text-slate-600 mb-1">
                                Password
                            </label>
                            <div className="relative">
                                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                                <input
                                    type="password"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    placeholder="Enter password"
                                    required
                                    className="w-full pl-10 pr-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                                />
                            </div>
                        </div>

                        <button
                            type="submit"
                            disabled={loading}
                            className="w-full py-2.5 px-4 bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white font-semibold rounded-lg text-sm flex items-center justify-center gap-2 transition"
                        >
                            <LogIn className="w-4 h-4" />
                            {loading ? "Signing in..." : "Login"}
                        </button>
                    </form>

                    <div className="mt-6 pt-5 border-t border-slate-100">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                            Quick Demo Logins (Click to fill)
                        </p>
                        <div className="grid grid-cols-3 gap-2">
                            {DEMO_USERS.map((u) => (
                                <button
                                    key={u.username}
                                    type="button"
                                    onClick={() => fillDemo(u)}
                                    className="p-2 rounded-lg border border-slate-200 hover:border-teal-500 hover:bg-teal-50/40 text-left transition"
                                >
                                    <div className="text-xs font-bold text-slate-800">{u.label}</div>
                                    <div className="text-[11px] text-slate-500">{u.username}</div>
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}