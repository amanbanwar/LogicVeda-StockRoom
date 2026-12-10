// interface NavbarProps {
//   categories: string[];
//   activeCategory: string;
//   search: string;
//   bagCount: number;
//   onCategoryChange: (category: string) => void;
//   onSearchChange: (value: string) => void;
// }

// export function Navbar({
//   categories,
//   activeCategory,
//   search,
//   bagCount,
//   onCategoryChange,
//   onSearchChange,
// }: NavbarProps) {
//   return (
//     <header className="site-header" id="top">
//       <div className="header-main section-shell">
//         <a className="brand" href="#top" aria-label="Kashvi home">
//           <span className="brand-mark">K</span>
//           <span className="brand-name">kashvi<span>®</span></span>
//         </a>
//         <nav className="desktop-nav" aria-label="Shop categories">
//           {categories.slice(1).map((category) => (
//             <button
//               className={`nav-link ${activeCategory === category ? 'is-active' : ''}`}
//               key={category}
//               onClick={() => {
//                 onCategoryChange(category);
//                 document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
//               }}
//               type="button"
//             >
//               {category}
//             </button>
//           ))}
//         </nav>
//         <div className="header-actions">
//           <label className="search-box">
//             <svg viewBox="0 0 24 24" aria-hidden="true">
//               <circle cx="10.8" cy="10.8" r="6.8" />
//               <path d="m16 16 4.2 4.2" />
//             </svg>
//             <input
//               aria-label="Search pieces"
//               onChange={(event) => onSearchChange(event.target.value)}
//               placeholder="Find your thing"
//               type="search"
//               value={search}
//             />
//           </label>
//           <button className="bag-button" type="button" aria-label={`Shopping bag, ${bagCount} items`}>
//             <svg viewBox="0 0 24 24" aria-hidden="true">
//               <path d="M5 8h14l1 12H4L5 8Z" />
//               <path d="M9 9V6a3 3 0 0 1 6 0v3" />
//             </svg>
//             <span>Bag</span>
//             <span className="bag-count">{bagCount}</span>
//           </button>
//         </div>
//       </div>
//       <nav className="mobile-nav" aria-label="Shop categories">
//         {categories.map((category) => (
//           <button
//             className={activeCategory === category ? 'is-active' : ''}
//             key={category}
//             onClick={() => {
//               onCategoryChange(category);
//               document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
//             }}
//             type="button"
//           >
//             {category}
//           </button>
//         ))}
//       </nav>
//     </header>
//   );
// }

import React from 'react';

type IconProps = { className?: string };

const Search: React.FC<IconProps> = (props) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-4-4" />
  </svg>
);

const User: React.FC<IconProps> = (props) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    <circle cx="12" cy="8" r="4" />
    <path d="M5 21a7 7 0 0 1 14 0" />
  </svg>
);

const Heart: React.FC<IconProps> = (props) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" />
  </svg>
);

const ShoppingBag: React.FC<IconProps> = (props) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    <path d="M5 8h14l1 12H4L5 8Z" />
    <path d="M9 9V6a3 3 0 0 1 6 0v3" />
  </svg>
);

const Upload: React.FC<IconProps> = (props) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    <path d="M12 16V4m0 0L7 9m5-5 5 5" />
    <path d="M4 16v4h16v-4" />
  </svg>
);

// Props passed down from App.tsx so the Navbar can update search & show live status
interface NavbarProps {
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  liveSynced: boolean;
  heldCount: number;
  onExcelUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onLogout: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  searchQuery,
  setSearchQuery,
  liveSynced,
  heldCount,
  onExcelUpload,
  onLogout,
}) => {
  return (
    <header className="bg-white sticky top-0 z-40 border-b border-pink-100 shadow-sm">
      <div className="max-w-7xl mx-auto px-6 h-20 flex items-center justify-between gap-6">
        
        {/* LEFT SECTION: Brand Logo + Navigation Links (Matches your uploaded layout) */}
        <div className="flex items-center gap-10">
          <div className="flex items-center gap-2 cursor-pointer">
            <span className="text-2xl font-black tracking-tight bg-gradient-to-r from-[#FF3F6C] to-[#FF905A] bg-clip-text text-transparent">
              KASHVI
            </span>
            <span className="text-[10px] font-extrabold uppercase bg-pink-100 text-[#FF3F6C] px-2 py-0.5 rounded-full">
              StockRoom
            </span>
          </div>

          {/* Store Navigation Tabs */}
          <nav className="hidden lg:flex items-center gap-7 text-sm font-semibold text-gray-700">
            <a href="#catalog" className="text-[#FF3F6C] border-b-2 border-[#FF3F6C] pb-1">All Styles</a>
            <a href="#kurtas" className="hover:text-[#FF3F6C] transition">Kurtas & Sets</a>
            <a href="#bottoms" className="hover:text-[#FF3F6C] transition">Palazzos</a>
            <a href="#dupattas" className="hover:text-[#FF3F6C] transition">Dupattas</a>
            <a href="#ageing" className="hover:text-[#FF3F6C] transition">90+ Days Ageing</a>
          </nav>
        </div>

        {/* CENTER SECTION: Instant Style Lookup Search Bar (<1 second lookup for store billing counter) */}
        <div className="flex-1 max-w-md relative">
          <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search style code (KRT-1042) or fabric..."
            className="w-full bg-gray-100 focus:bg-white border border-transparent focus:border-[#FF3F6C] rounded-full pl-10 pr-4 py-2 text-sm outline-none transition"
          />
        </div>

        {/* RIGHT SECTION: Action Icons (Matches top-right icons in your uploaded design) */}
        <div className="flex items-center gap-5">
          {/* Live WebSocket Sync Badge */}
          {liveSynced && (
            <span className="hidden sm:inline-block bg-emerald-500 text-white text-[11px] font-bold px-2.5 py-1 rounded-full animate-pulse">
              ● Live Synced
            </span>
          )}

          {/* Upload 4,806-row Stock Dump Excel Button */}
          <label
            title="Upload KASHVI_STOCK_DUMP_18NOV.xlsx"
            className="cursor-pointer flex items-center gap-1.5 bg-pink-50 hover:bg-pink-100 text-[#FF3F6C] text-xs font-bold px-3 py-2 rounded-full transition"
          >
            <Upload className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Import XLSX</span>
            <input type="file" accept=".xlsx" onChange={onExcelUpload} className="hidden" />
          </label>

          {/* Customer Holds Badge (Replaces Wishlist icon from template with active 3-day holds count) */}
          <div className="relative cursor-pointer text-gray-700 hover:text-[#FF3F6C]" title="Active Customer Holds">
            <Heart className="w-5 h-5" />
            <span className="absolute -top-2 -right-2 bg-[#FF3F6C] text-white text-[10px] font-bold w-4 h-4 rounded-full flex items-center justify-center">
              {heldCount}
            </span>
          </div>

          {/* Transfers In-Transit Icon (Replaces Shopping Bag icon from template) */}
          <div className="relative cursor-pointer text-gray-700 hover:text-[#FF3F6C]" title="Tempo Transfers In-Transit">
            <ShoppingBag className="w-5 h-5" />
            <span className="absolute -top-2 -right-2 bg-amber-500 text-white text-[10px] font-bold w-4 h-4 rounded-full flex items-center justify-center">
              2
            </span>
          </div>

          {/* Logout / Staff Profile Button */}
          <button
            onClick={onLogout}
            title="Sign Out"
            className="flex items-center gap-1 text-gray-700 hover:text-[#FF3F6C] text-xs font-bold"
          >
            <User className="w-5 h-5" />
          </button>
        </div>
      </div>
    </header>
  );
};