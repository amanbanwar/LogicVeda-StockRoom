import React from 'react';

interface Site {
  id: string;
  code: string;
  name: string;
}

interface Variant {
  id: string;
  colour: string;
  size: string;
}

interface Balance {
  siteId: string;
  skuId: string;
  onHand: number;
  held: number;
  available: number;
}

interface StockGridProps {
  styleData: {
    styleCode: string;
    name: string;
    category: string;
    fabric?: string;
    mrp: number;
    season?: string;
  };
  sites: Site[];
  variants: Variant[];
  balances: Balance[];
  onHoldClick: (skuId: string, siteId: string) => void;
}

const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'Free'];

export const StockGrid: React.FC<StockGridProps> = ({
  styleData,
  sites,
  variants,
  balances,
  onHoldClick,
}) => {
  const colours = Array.from(new Set(variants.map((v) => v.colour)));

  const getCell = (siteId: string, colour: string, size: string) => {
    const variant = variants.find((v) => v.colour === colour && v.size === size);
    if (!variant) return null;
    const bal = balances.find((b) => b.siteId === siteId && b.skuId === variant.id);
    return {
      skuId: variant.id,
      available: bal?.available ?? 0,
      held: bal?.held ?? 0,
    };
  };

  return (
    <div className="bg-white rounded-2xl shadow-md border border-pink-100 overflow-hidden">
      {/* Vibrant Myntra-style Header Banner */}
      <div className="bg-gradient-to-r from-[#FF3F6C] via-[#FF5E62] to-[#FF905A] p-5 text-white flex flex-wrap justify-between items-center">
        <div>
          <div className="flex items-center gap-3">
            <span className="bg-white/20 backdrop-blur-sm px-3 py-1 rounded-full text-xs font-bold tracking-wider">
              {styleData.styleCode}
            </span>
            <span className="bg-amber-300 text-gray-900 px-2.5 py-0.5 rounded-full text-xs font-extrabold">
              {styleData.season || 'FEST26'}
            </span>
          </div>
          <h2 className="text-2xl font-extrabold mt-1 tracking-tight">{styleData.name}</h2>
          <p className="text-pink-100 text-sm">
            Category: {styleData.category} • Fabric: {styleData.fabric || 'Cotton Blend'}
          </p>
        </div>

        <div className="text-right">
          <div className="text-xs uppercase tracking-wider text-pink-100 font-semibold">MRP (All Sizes)</div>
          <div className="text-3xl font-black">₹{styleData.mrp.toLocaleString('en-IN')}</div>
        </div>
      </div>

      {/* Site-by-Site Matrix (Optimized for 1366x768 store screens) */}
      <div className="p-4 overflow-x-auto">
        {colours.map((colour) => (
          <div key={colour} className="mb-6 last:mb-0">
            <div className="flex items-center gap-2 mb-2">
              <span className="w-3.5 h-3.5 rounded-full bg-[#FF3F6C] inline-block"></span>
              <h3 className="font-bold text-gray-800 text-lg">Shade: {colour}</h3>
            </div>

            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="bg-pink-50 text-gray-700 border-b border-pink-200">
                  <th className="py-2.5 px-3 text-left font-bold">Store / Godown</th>
                  {SIZES.map((sz) => (
                    <th key={sz} className="py-2.5 px-3 text-center font-bold w-20">
                      {sz}
                    </th>
                  ))}
                  <th className="py-2.5 px-3 text-center font-bold bg-pink-100/70">Total Avail.</th>
                </tr>
              </thead>
              <tbody>
                {sites.map((site) => {
                  let rowTotal = 0;
                  return (
                    <tr key={site.id} className="border-b border-gray-100 hover:bg-rose-50/40 transition">
                      <td className="py-2.5 px-3 font-semibold text-gray-800">
                        <span className="text-xs font-bold text-[#FF3F6C] mr-1.5">[{site.code}]</span>
                        {site.name}
                      </td>
                      {SIZES.map((sz) => {
                        const cell = getCell(site.id, colour, sz);
                        if (!cell) {
                          return (
                            <td key={sz} className="py-2 px-3 text-center text-gray-300">
                              —
                            </td>
                          );
                        }
                        rowTotal += cell.available;
                        const isLow = cell.available === 1;
                        const isOut = cell.available === 0;

                        return (
                          <td key={sz} className="py-2 px-2 text-center">
                            <button
                              onClick={() => cell.available > 0 && onHoldClick(cell.skuId, site.id)}
                              title={cell.available > 0 ? 'Click to place 3-day Customer Hold' : 'Out of stock'}
                              className={`w-14 py-1.5 rounded-lg font-extrabold text-sm transition ${
                                isOut
                                  ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                                  : isLow
                                  ? 'bg-amber-100 text-amber-800 border border-amber-300 hover:bg-amber-200'
                                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-[#FF3F6C] hover:text-white'
                              }`}
                            >
                              {cell.available}
                            </button>
                            {cell.held > 0 && (
                              <div className="text-[10px] font-bold text-purple-600 mt-0.5">
                                ({cell.held} held)
                              </div>
                            )}
                          </td>
                        );
                      })}
                      <td className="py-2.5 px-3 text-center font-black text-gray-900 bg-pink-50/40">
                        {rowTotal}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}
      </div>
    </div>
  );
};