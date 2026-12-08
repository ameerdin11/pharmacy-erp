import React from "react";
import {
    LayoutDashboard,
    ShoppingCart,
    History,
    RotateCcw,
    Users,
    FileText,
    Pill,
    Package,
    CalendarClock,
    Truck,
    Wallet,
    BarChart3,
    Settings,
    LogOut,
} from "lucide-react";

const NAV_ITEMS = [
    { id: "dashboard", label: "Dashboard", icon: LayoutDashboard, roles: ["ADMIN", "PHARMACIST"] },
    { id: "pos", label: "POS / New Sale", icon: ShoppingCart, shortcut: "F2", roles: ["ADMIN", "PHARMACIST", "CASHIER"] },
    { id: "sales-history", label: "Sales History", icon: History, roles: ["ADMIN", "PHARMACIST", "CASHIER"] },
    { id: "sales-returns", label: "Sales Returns", icon: RotateCcw, roles: ["ADMIN", "PHARMACIST"] },
    { id: "customers", label: "Customers", icon: Users, roles: ["ADMIN", "PHARMACIST", "CASHIER"] },
    { id: "prescriptions", label: "Prescriptions", icon: FileText, roles: ["ADMIN", "PHARMACIST"] },
    { id: "medicines", label: "Medicines", icon: Pill, roles: ["ADMIN", "PHARMACIST", "CASHIER"] },
    { id: "inventory", label: "Inventory", icon: Package, roles: ["ADMIN", "PHARMACIST"] },
    { id: "expiry", label: "Expiry Management", icon: CalendarClock, roles: ["ADMIN", "PHARMACIST"] },
    { id: "purchases", label: "Purchases & Suppliers", icon: Truck, shortcut: "F3", roles: ["ADMIN", "PHARMACIST"] },
    { id: "accounts", label: "Cash & Accounts", icon: Wallet, roles: ["ADMIN"] },
    { id: "reports", label: "Reports", icon: BarChart3, roles: ["ADMIN", "PHARMACIST"] },
    { id: "settings", label: "Settings", icon: Settings, roles: ["ADMIN"] },
];

export default function Sidebar({ activeTab, onSelectTab, user, onLogout }) {
    const allowedItems = NAV_ITEMS.filter((item) => item.roles.includes(user.role));

    return (
        <aside className="w-64 bg-slate-950 text-slate-300 flex flex-col justify-between shrink-0 select-none">
            <div className="p-4 overflow-y-auto">
                <div className="flex items-center gap-2.5 px-2 py-2 mb-4 border-b border-slate-800 pb-4">
                    <div className="w-9 h-9 rounded-lg bg-teal-500/20 text-teal-400 flex items-center justify-center font-bold">
                        Rx
                    </div>
                    <div>
                        <div className="text-sm font-bold text-white leading-tight">PHARMACY ERP</div>
                        <div className="text-[11px] text-slate-400">Desktop POS & Stock</div>
                    </div>
                </div>

                <nav className="space-y-1">
                    {allowedItems.map((item) => {
                        const Icon = item.icon;
                        const active = activeTab === item.id;
                        return (
                            <button
                                key={item.id}
                                onClick={() => onSelectTab(item.id)}
                                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-medium transition ${active
                                    ? "bg-teal-600/20 text-teal-300 border border-teal-500/30"
                                    : "text-slate-300 hover:bg-slate-900 hover:text-white"
                                    }`}
                            >
                                <span className="flex items-center gap-2.5">
                                    <Icon className="w-4 h-4" />
                                    {item.label}
                                </span>
                                {item.shortcut && (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
                                        {item.shortcut}
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </nav>
            </div>

            <div className="p-4 border-t border-slate-800">
                <button
                    onClick={onLogout}
                    className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium bg-slate-900 hover:bg-red-950/60 text-slate-300 hover:text-red-300 transition"
                >
                    <LogOut className="w-4 h-4" />
                    Sign Out
                </button>
            </div>
        </aside>
    );
}