import React, { useEffect, useState } from "react";
import {
    TrendingUp,
    DollarSign,
    Pill,
    AlertTriangle,
    CalendarX,
    Users,
    Wallet,
} from "lucide-react";

const API_BASE = "http://localhost:8000";

export default function Dashboard({ user }) {
    const [summary, setSummary] = useState(null);
    const [error, setError] = useState("");
    const canSeeProfit = user.role === "ADMIN";

    useEffect(() => {
        fetch(`${API_BASE}/api/dashboard/summary`)
            .then((res) => {
                if (!res.ok) throw new Error("Could not load dashboard figures.");
                return res.json();
            })
            .then((data) => setSummary(data))
            .catch((err) => setError(err.message));
    }, []);

    const formatRs = (val = 0) =>
        `Rs. ${Number(val).toLocaleString("en-PK", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        })}`;

    return (
        <div className="p-6 space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-xl font-bold text-slate-900">Dashboard</h1>
                    <p className="text-xs text-slate-500">
                        Welcome, {user.full_name}. Live figures from local pharmacy records.
                    </p>
                </div>
                <span className="text-xs font-medium px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700">
                    Today
                </span>
            </div>

            {error && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
                    {error}
                </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                    <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                        <span>TODAY&apos;S SALES</span>
                        <DollarSign className="w-4 h-4 text-teal-600" />
                    </div>
                    <div className="mt-2 text-xl font-bold text-slate-900">
                        {formatRs(summary?.today_sales)}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">
                        {summary?.today_invoices ?? 0} invoice(s)
                    </div>
                </div>

                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                    <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                        <span>YESTERDAY&apos;S SALES</span>
                        <DollarSign className="w-4 h-4 text-slate-500" />
                    </div>
                    <div className="mt-2 text-xl font-bold text-slate-900">
                        {formatRs(summary?.yesterday_sales)}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">Previous calendar day</div>
                </div>

                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                    <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                        <span>TODAY&apos;S EXPENSES</span>
                        <DollarSign className="w-4 h-4 text-red-600" />
                    </div>
                    <div className="mt-2 text-xl font-bold text-red-700">
                        {formatRs(summary?.today_expenses)}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">All recorded payment methods</div>
                </div>

                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                    <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                        <span>NET CASH TODAY</span>
                        <Wallet className="w-4 h-4 text-emerald-600" />
                    </div>
                    <div className="mt-2 text-xl font-bold text-emerald-700">
                        {formatRs(summary?.today_net_cash)}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">
                        Cash sales + khata collections − cash expenses (card excluded)
                    </div>
                </div>

                {canSeeProfit && (
                    <>
                        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                            <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                                <span>TODAY&apos;S GROSS PROFIT</span>
                                <TrendingUp className="w-4 h-4 text-emerald-600" />
                            </div>
                            <div className="mt-2 text-xl font-bold text-slate-900">
                                {formatRs(summary?.today_gross_profit)}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-1">Net sales minus batch COGS</div>
                        </div>

                        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                            <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                                <span>TODAY&apos;S NET PROFIT</span>
                                <TrendingUp className="w-4 h-4 text-teal-600" />
                            </div>
                            <div className="mt-2 text-xl font-bold text-slate-900">
                                {formatRs(summary?.today_net_profit)}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-1">After expenses & losses</div>
                        </div>
                    </>
                )}

                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                    <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                        <span>TOTAL MEDICINES</span>
                        <Pill className="w-4 h-4 text-blue-600" />
                    </div>
                    <div className="mt-2 text-xl font-bold text-slate-900">
                        {summary?.total_medicines ?? 0}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">Active catalogue items</div>
                </div>

                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                    <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                        <span>TOTAL STOCK VALUE</span>
                        <AlertTriangle className="w-4 h-4 text-purple-600" />
                    </div>
                    <div className="mt-2 text-xl font-bold text-slate-900">
                        {canSeeProfit
                            ? formatRs(summary?.stock_cost_value)
                            : formatRs(summary?.stock_retail_value)}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">
                        {canSeeProfit ? `Retail ${formatRs(summary?.stock_retail_value)}` : "At retail value"}
                    </div>
                </div>

                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                    <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                        <span>EXPIRED BATCHES</span>
                        <CalendarX className="w-4 h-4 text-red-600" />
                    </div>
                    <div className="mt-2 text-xl font-bold text-red-600">
                        {summary?.expired_batches ?? 0}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">Blocked from sale</div>
                </div>

                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                    <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                        <span>CUSTOMERS</span>
                        <Users className="w-4 h-4 text-slate-600" />
                    </div>
                    <div className="mt-2 text-xl font-bold text-slate-900">
                        {summary?.total_customers ?? 0}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">Registered profiles</div>
                </div>
            </div>
        </div>
    );
}