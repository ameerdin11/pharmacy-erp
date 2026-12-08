import React, { useEffect, useState } from "react";
import { CalendarClock, Activity, ShieldAlert } from "lucide-react";

const API_BASE = "http://localhost:8000";

export default function Reports({ mode = "reports" }) {
    const [subTab, setSubTab] = useState(mode === "expiry" ? "expiry" : "movements");
    const [batches, setBatches] = useState([]);
    const [movements, setMovements] = useState([]);
    const [auditLogs, setAuditLogs] = useState([]);

    useEffect(() => {
        setSubTab(mode === "expiry" ? "expiry" : "movements");
    }, [mode]);

    useEffect(() => {
        fetch(`${API_BASE}/api/batches`)
            .then((r) => (r.ok ? r.json() : []))
            .then(setBatches)
            .catch(() => { });

        fetch(`${API_BASE}/api/stock-movements?limit=150`)
            .then((r) => (r.ok ? r.json() : []))
            .then(setMovements)
            .catch(() => { });

        fetch(`${API_BASE}/api/audit-logs?limit=150`)
            .then((r) => (r.ok ? r.json() : []))
            .then(setAuditLogs)
            .catch(() => { });
    }, [subTab]);

    const riskBatches = batches.filter(
        (b) => Number(b.available_qty) > 0 && (b.is_expired || Number(b.days_left) <= 90)
    );

    return (
        <div className="p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="text-xl font-bold text-slate-900">
                        {subTab === "expiry" ? "Expiry Management" : "Reports, Stock Ledger & Audit Logs"}
                    </h1>
                    <p className="text-xs text-slate-500">
                        Track near-expiry/expired batches, batch stock movements, and system audit trail.
                    </p>
                </div>

                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => setSubTab("expiry")}
                        className={`px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border ${subTab === "expiry"
                            ? "bg-slate-900 text-white border-slate-900"
                            : "bg-white text-slate-700 border-slate-300"
                            }`}
                    >
                        <CalendarClock className="w-3.5 h-3.5" /> Expiry Watch ({riskBatches.length})
                    </button>
                    <button
                        type="button"
                        onClick={() => setSubTab("movements")}
                        className={`px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border ${subTab === "movements"
                            ? "bg-slate-900 text-white border-slate-900"
                            : "bg-white text-slate-700 border-slate-300"
                            }`}
                    >
                        <Activity className="w-3.5 h-3.5" /> Stock Movements
                    </button>
                    <button
                        type="button"
                        onClick={() => setSubTab("audit")}
                        className={`px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border ${subTab === "audit"
                            ? "bg-slate-900 text-white border-slate-900"
                            : "bg-white text-slate-700 border-slate-300"
                            }`}
                    >
                        <ShieldAlert className="w-3.5 h-3.5" /> Audit Logs
                    </button>
                </div>
            </div>

            {subTab === "expiry" && (
                <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase">
                                <th className="py-3 px-4">Medicine</th>
                                <th className="py-3 px-4">Batch No</th>
                                <th className="py-3 px-4">Expiry Date</th>
                                <th className="py-3 px-4">Stock</th>
                                <th className="py-3 px-4">Status</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs">
                            {riskBatches.length === 0 ? (
                                <tr>
                                    <td colSpan={5} className="py-8 text-center text-slate-400">
                                        No expired or near-expiry (&lt;= 90 days) batches with stock.
                                    </td>
                                </tr>
                            ) : (
                                riskBatches.map((b) => (
                                    <tr key={b.id} className={b.is_expired ? "bg-red-50/70" : "bg-amber-50/50"}>
                                        <td className="py-3 px-4 font-semibold text-slate-900">
                                            {b.medicine_name} <span className="font-normal text-slate-500">{b.strength}</span>
                                        </td>
                                        <td className="py-3 px-4 font-mono text-[11px]">{b.batch_no}</td>
                                        <td className="py-3 px-4">{b.expiry_date}</td>
                                        <td className="py-3 px-4 font-semibold">{b.available_qty}</td>
                                        <td className="py-3 px-4">
                                            {b.is_expired ? (
                                                <span className="px-2 py-0.5 rounded bg-red-100 text-red-700 text-[11px] font-bold">
                                                    EXPIRED (Blocked)
                                                </span>
                                            ) : (
                                                <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[11px] font-bold">
                                                    Exp in {b.days_left}d
                                                </span>
                                            )}
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            )}

            {subTab === "movements" && (
                <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase">
                                <th className="py-3 px-4">Time</th>
                                <th className="py-3 px-4">Type</th>
                                <th className="py-3 px-4">Medicine / Batch</th>
                                <th className="py-3 px-4">Change</th>
                                <th className="py-3 px-4">New Qty</th>
                                <th className="py-3 px-4">Reference</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs">
                            {movements.length === 0 ? (
                                <tr>
                                    <td colSpan={6} className="py-8 text-center text-slate-400">
                                        No stock movements recorded yet.
                                    </td>
                                </tr>
                            ) : (
                                movements.map((m) => (
                                    <tr key={m.id} className="hover:bg-slate-50">
                                        <td className="py-3 px-4 text-[11px] text-slate-400">{m.created_at}</td>
                                        <td className="py-3 px-4 font-semibold text-slate-800">{m.movement_type}</td>
                                        <td className="py-3 px-4">
                                            <span className="font-semibold text-slate-900">{m.medicine_name}</span>{" "}
                                            <span className="font-mono text-[11px] text-slate-400">
                                                [{m.batch_no || "—"}]
                                            </span>
                                        </td>
                                        <td
                                            className={`py-3 px-4 font-bold ${Number(m.change_qty) >= 0 ? "text-emerald-700" : "text-red-600"
                                                }`}
                                        >
                                            {Number(m.change_qty) > 0 ? `+${m.change_qty}` : m.change_qty}
                                        </td>
                                        <td className="py-3 px-4 font-semibold">{m.new_qty}</td>
                                        <td className="py-3 px-4 font-mono text-[11px] text-slate-600">
                                            {m.reference || "—"}
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            )}

            {subTab === "audit" && (
                <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase">
                                <th className="py-3 px-4">Time</th>
                                <th className="py-3 px-4">User</th>
                                <th className="py-3 px-4">Action</th>
                                <th className="py-3 px-4">Entity</th>
                                <th className="py-3 px-4">Details</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs">
                            {auditLogs.length === 0 ? (
                                <tr>
                                    <td colSpan={5} className="py-8 text-center text-slate-400">
                                        No audit logs recorded yet.
                                    </td>
                                </tr>
                            ) : (
                                auditLogs.map((log) => (
                                    <tr key={log.id} className="hover:bg-slate-50">
                                        <td className="py-3 px-4 text-[11px] text-slate-400">{log.created_at}</td>
                                        <td className="py-3 px-4 font-semibold text-slate-800">{log.username}</td>
                                        <td className="py-3 px-4 text-teal-700 font-semibold">{log.action}</td>
                                        <td className="py-3 px-4 font-mono text-[11px]">{log.entity || "—"}</td>
                                        <td className="py-3 px-4 text-slate-600">{log.details || "—"}</td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}