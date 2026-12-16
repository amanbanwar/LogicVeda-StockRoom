// import { useEffect, useState } from 'react';
// import { type Product, type ProductSize } from './ProductCard';

// interface StockModalProps {
//   product: Product;
//   onClose: () => void;
//   onReserve: (productId: string, size: ProductSize, locationId: string) => void;
// }

// const sizes: ProductSize[] = ['XS', 'S', 'M', 'L', 'XL'];

// export function StockModal({ product, onClose, onReserve }: StockModalProps) {
//   const firstAvailableSize = sizes.find((size) =>
//     product.locations.some((location) => location.stock[size] > 0),
//   ) ?? 'S';
//   const [selectedSize, setSelectedSize] = useState<ProductSize>(firstAvailableSize);
//   const [selectedLocationId, setSelectedLocationId] = useState(
//     product.locations.find((location) => location.stock[firstAvailableSize] > 0)?.id ?? '',
//   );
//   const availableLocations = product.locations.filter(
//     (location) => location.stock[selectedSize] > 0,
//   );
//   const selectedLocation = availableLocations.find(
//     (location) => location.id === selectedLocationId,
//   );
//   const availableCount = availableLocations.reduce(
//     (total, location) => total + location.stock[selectedSize],
//     0,
//   );

//   useEffect(() => {
//     const handleKeyDown = (event: KeyboardEvent) => {
//       if (event.key === 'Escape') onClose();
//     };
//     document.addEventListener('keydown', handleKeyDown);
//     document.body.classList.add('modal-open');
//     return () => {
//       document.removeEventListener('keydown', handleKeyDown);
//       document.body.classList.remove('modal-open');
//     };
//   }, [onClose]);

//   const changeSize = (size: ProductSize) => {
//     setSelectedSize(size);
//     setSelectedLocationId(
//       product.locations.find((location) => location.stock[size] > 0)?.id ?? '',
//     );
//   };

//   return (
//     <div
//       className="modal-backdrop"
//       onMouseDown={(event) => {
//         if (event.target === event.currentTarget) onClose();
//       }}
//       role="presentation"
//     >
//       <section
//         aria-labelledby="stock-modal-title"
//         aria-modal="true"
//         className="stock-modal"
//         role="dialog"
//       >
//         <button className="modal-close" onClick={onClose} type="button" aria-label="Close size and stock details">
//           ×
//         </button>
//         <div className="modal-image">
//           <img src={product.image} alt={product.name} />
//           <span className="modal-image-caption">THE KASHVI EDIT</span>
//         </div>
//         <div className="modal-content">
//           <span className="eyebrow">{product.category} · {product.colour}</span>
//           <h2 id="stock-modal-title">{product.name}</h2>
//           <div className="modal-price-row">
//             <strong>₹{product.price.toLocaleString('en-IN')}</strong>
//             <span>₹{product.originalPrice.toLocaleString('en-IN')}</span>
//           </div>
//           <p className="modal-description">
//             An easy favourite with a thoughtful fit and a little something special. Find your size at a store near you.
//           </p>
//           <div className="modal-field">
//             <div className="field-heading">
//               <span>Choose your size</span>
//               <span className="size-guide">SIZE GUIDE ↗</span>
//             </div>
//             <div className="size-options">
//               {sizes.map((size) => {
//                 const inStock = product.locations.some((location) => location.stock[size] > 0);
//                 return (
//                   <button
//                     aria-pressed={selectedSize === size}
//                     className={`size-option ${selectedSize === size ? 'is-selected' : ''}`}
//                     disabled={!inStock}
//                     key={size}
//                     onClick={() => changeSize(size)}
//                     type="button"
//                   >
//                     {size}
//                   </button>
//                 );
//               })}
//             </div>
//           </div>
//           <div className="modal-field">
//             <div className="field-heading">
//               <span>Available at</span>
//               <span className="availability-count">
//                 {availableCount} {availableCount === 1 ? 'piece' : 'pieces'} nearby
//               </span>
//             </div>
//             <div className="location-options">
//               {availableLocations.length > 0 ? availableLocations.map((location) => (
//                 <button
//                   aria-pressed={selectedLocationId === location.id}
//                   className={`location-option ${selectedLocationId === location.id ? 'is-selected' : ''}`}
//                   key={location.id}
//                   onClick={() => setSelectedLocationId(location.id)}
//                   type="button"
//                 >
//                   <span className="location-radio" />
//                   <span className="location-name">{location.name}</span>
//                   <span className="location-qty">{location.stock[selectedSize]} available</span>
//                 </button>
//               )) : (
//                 <p className="no-stock">This size is currently out of stock.</p>
//               )}
//             </div>
//           </div>
//           <button
//             className="reserve-button"
//             disabled={!selectedLocation}
//             onClick={() => {
//               if (selectedLocation) onReserve(product.id, selectedSize, selectedLocation.id);
//             }}
//             type="button"
//           >
//             {selectedLocation ? 'Add to bag' : 'Currently unavailable'}
//             <span aria-hidden="true">↗</span>
//           </button>
//           <p className="modal-footnote">Stock is updated live as you shop. Complimentary delivery over ₹3,000.</p>
//         </div>
//       </section>
//     </div>
//   );
// }

import React, { useState } from 'react';
import { X, ShieldCheck, Truck } from 'lucide-react';

interface StockVariant {
  id: string;
  colour: string;
  size: string;
}

interface StockSite {
  id: string;
  code: string;
  name: string;
}

interface StockBalance {
  siteId: string;
  skuId: string;
  available: number;
  held: number;
}

interface StockData {
  style: {
    styleCode: string;
    category: string;
    name: string;
    mrp: number;
  };
  sites: StockSite[];
  variants: StockVariant[];
  balances: StockBalance[];
}

interface StockModalProps {
  stockData: StockData | null;
  onClose: () => void;
  onPlaceHold: (skuId: string, siteId: string, customerName: string, phone: string) => void;
}

const SIZES = ['S', 'M', 'L', 'XL', 'XXL', 'Free'];

export const StockModal: React.FC<StockModalProps> = ({ stockData, onClose, onPlaceHold }) => {
  const [holdTarget, setHoldTarget] = useState<{ skuId: string; siteId: string; label: string } | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');

  if (!stockData) return null;

  const { style, sites, variants, balances } = stockData;
  const colours = Array.from(new Set(variants.map((variant) => variant.colour)));

  const getCell = (siteId: string, colour: string, size: string) => {
    const variant = variants.find((entry) => entry.colour === colour && entry.size === size);
    if (!variant) return null;
    const bal = balances.find((entry) => entry.siteId === siteId && entry.skuId === variant.id);
    return {
      skuId: variant.id,
      available: bal?.available ?? 0,
      held: bal?.held ?? 0,
    };
  };

  const submitHold = (e: React.FormEvent) => {
    e.preventDefault();
    if (!holdTarget) return;
    onPlaceHold(holdTarget.skuId, holdTarget.siteId, customerName, phone);
    setHoldTarget(null);
    setCustomerName('');
    setPhone('');
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-5xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-pink-100">
        
        {/* Top Gradient Header */}
        <div className="bg-gradient-to-r from-[#FF3F6C] to-[#FF905A] p-6 text-white flex justify-between items-start">
          <div>
            <span className="bg-white/20 px-3 py-1 rounded-full text-xs font-extrabold">
              {style.styleCode} • {style.category}
            </span>
            <h2 className="text-2xl font-black mt-2">{style.name}</h2>
            <p className="text-pink-100 text-sm mt-0.5">
              MRP: ₹{style.mrp.toLocaleString('en-IN')} • Click any green size box to reserve a 3-day Customer Hold
            </p>
          </div>
          <button onClick={onClose} className="bg-white/20 hover:bg-white/30 p-2 rounded-full transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 3-Day Hold Quick Form (Appears when staff click a size cell) */}
        {holdTarget && (
          <form onSubmit={submitHold} className="bg-amber-50 border-b border-amber-200 p-4 flex flex-wrap items-center gap-3">
            <ShieldCheck className="w-5 h-5 text-amber-600" />
            <span className="text-xs font-extrabold text-amber-900">
              Reserve 3-Day Hold ({holdTarget.label}):
            </span>
            <input
              required
              type="text"
              placeholder="Customer Name"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              className="border border-amber-300 rounded-lg px-3 py-1.5 text-xs bg-white"
            />
            <input
              required
              type="tel"
              placeholder="Phone Number"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="border border-amber-300 rounded-lg px-3 py-1.5 text-xs bg-white"
            />
            <button type="submit" className="bg-[#FF3F6C] text-white text-xs font-bold px-4 py-1.5 rounded-lg">
              Confirm Hold
            </button>
            <button type="button" onClick={() => setHoldTarget(null)} className="text-xs text-gray-500 underline">
              Cancel
            </button>
          </form>
        )}

        {/* Matrix Body: Colours vs Sizes across all 7 Sites */}
        <div className="p-6 space-y-6">
          {colours.map((colour) => (
            <div key={colour}>
              <h3 className="font-extrabold text-gray-800 text-base mb-2 flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-[#FF3F6C]"></span>
                Shade: {colour}
              </h3>

              <div className="overflow-x-auto rounded-xl border border-gray-200">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="bg-pink-50 text-gray-700 border-b border-pink-100">
                      <th className="py-2.5 px-4 text-left font-bold">Site / Store</th>
                      {SIZES.map((sz) => (
                        <th key={sz} className="py-2.5 px-3 text-center font-bold w-16">{sz}</th>
                      ))}
                      <th className="py-2.5 px-4 text-center font-bold bg-pink-100/60">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sites.map((site) => {
                      let total = 0;
                      return (
                        <tr key={site.id} className="border-b border-gray-100 hover:bg-rose-50/30">
                          <td className="py-2.5 px-4 font-semibold text-gray-800">
                            <span className="text-xs font-black text-[#FF3F6C] mr-1.5">[{site.code}]</span>
                            {site.name}
                          </td>
                          {SIZES.map((sz) => {
                            const cell = getCell(site.id, colour, sz);
                            if (!cell) return <td key={sz} className="text-center text-gray-300">—</td>;
                            total += cell.available;
                            return (
                              <td key={sz} className="py-2 px-1.5 text-center">
                                <button
                                  disabled={cell.available === 0}
                                  onClick={() =>
                                    setHoldTarget({
                                      skuId: cell.skuId,
                                      siteId: site.id,
                                      label: `${site.code} • ${colour} • ${sz}`,
                                    })
                                  }
                                  className={`w-12 py-1 rounded-lg font-extrabold text-xs transition ${
                                    cell.available === 0
                                      ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                                      : 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-[#FF3F6C] hover:text-white'
                                  }`}
                                >
                                  {cell.available}
                                </button>
                                {cell.held > 0 && (
                                  <div className="text-[10px] font-bold text-purple-600">({cell.held} held)</div>
                                )}
                              </td>
                            );
                          })}
                          <td className="py-2.5 px-4 text-center font-black bg-pink-50/40">{total}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>

        {/* Footer Note */}
        <div className="bg-gray-50 px-6 py-3 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
          <span className="flex items-center gap-1.5">
            <Truck className="w-4 h-4 text-[#FF3F6C]" /> Stock updates automatically across all stores without refresh.
          </span>
          <button onClick={onClose} className="font-bold text-gray-700 hover:text-black">Close</button>
        </div>
      </div>
    </div>
  );
};