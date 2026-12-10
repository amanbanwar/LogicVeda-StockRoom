// export type ProductSize = 'XS' | 'S' | 'M' | 'L' | 'XL';

// export interface ProductLocation {
//   id: string;
//   name: string;
//   code: string;
//   stock: Record<ProductSize, number>;
// }

// export interface Product {
//   id: string;
//   name: string;
//   category: string;
//   price: number;
//   originalPrice: number;
//   label: string;
//   colour: string;
//   image: string;
//   locations: ProductLocation[];
// }

// interface ProductCardProps {
//   product: Product;
//   index: number;
//   onSelect: () => void;
// }

// const formatPrice = (price: number) =>
//   `₹${price.toLocaleString('en-IN')}`;

// export function ProductCard({ product, index, onSelect }: ProductCardProps) {
//   const totalStock = product.locations.reduce(
//     (total, location) =>
//       total + Object.values(location.stock).reduce((sum, quantity) => sum + quantity, 0),
//     0,
//   );

//   return (
//     <article className="product-card" style={{ animationDelay: `${index * 70}ms` }}>
//       <button
//         className="product-image-button"
//         onClick={onSelect}
//         type="button"
//         aria-label={`View ${product.name}`}
//       >
//         <div className="product-image-wrap">
//           <img className="product-image" src={product.image} alt={product.name} loading="lazy" />
//           <span className={`product-label ${product.label === 'LOW STOCK' ? 'is-low-stock' : ''}`}>
//             {product.label}
//           </span>
//           <span className="quick-view">Quick view <span aria-hidden="true">↗</span></span>
//         </div>
//       </button>
//       <div className="product-info">
//         <div className="product-title-row">
//           <div>
//             <span className="product-category">{product.category} <span>·</span> {product.colour}</span>
//             <h3>{product.name}</h3>
//           </div>
//           <button
//             className="product-open"
//             onClick={onSelect}
//             type="button"
//             aria-label={`Check sizes for ${product.name}`}
//           >
//             ↗
//           </button>
//         </div>
//         <div className="product-bottom-row">
//           <div className="product-prices">
//             <span className="product-price">{formatPrice(product.price)}</span>
//             <span className="product-original-price">{formatPrice(product.originalPrice)}</span>
//           </div>
//           <span className={`stock-caption ${totalStock <= 10 ? 'is-limited' : ''}`}>
//             <span className="stock-dot" /> {totalStock <= 10 ? 'Few left' : 'In stock'}
//           </span>
//         </div>
//       </div>
//     </article>
//   );
// }

import React, { useState } from 'react';

interface Variant {
  id: string;
  colour: string;
  size: string;
}

interface ProductCardProps {
  product: {
    id: string;
    styleCode: string;
    name: string;
    category: string;
    mrp: number;
    season?: string;
    imageUrl?: string;
    variants: Variant[];
  };
  onSelectProduct: (productId: string) => void;
}

// Helper to turn Kashvi shade names into real CSS swatch circle colors
const getSwatchColor = (colour: string) => {
  const c = colour.toLowerCase();
  if (c.includes('maroon') || c.includes('wine')) return '#800020';
  if (c.includes('pink') || c.includes('rani')) return '#FF3F6C';
  if (c.includes('blue') || c.includes('navy')) return '#1E3A8A';
  if (c.includes('yellow') || c.includes('mustard')) return '#EAB308';
  if (c.includes('green') || c.includes('emerald')) return '#059669';
  if (c.includes('white') || c.includes('off white')) return '#F3F4F6';
  return '#D97706';
};

export const ProductCard: React.FC<ProductCardProps> = ({ product, onSelectProduct }) => {
  // Extract unique colours available for this style
  const colours = Array.from(new Set(product.variants?.map((v) => v.colour) || ['Maroon', 'Wine']));
  const [activeColour, setActiveColour] = useState(colours[0]);

  return (
    <div
      onClick={() => onSelectProduct(product.id)}
      className="group bg-white rounded-2xl border border-gray-100 hover:border-[#FF3F6C] hover:shadow-xl transition-all duration-200 cursor-pointer overflow-hidden flex flex-col"
    >
      {/* Top Garment Image Container (Matches the tall studio cards in your uploaded design) */}
      <div className="relative aspect-[3/4] bg-gradient-to-b from-pink-50/70 to-amber-50/50 overflow-hidden">
        <img
          src={
            product.imageUrl ||
            `https://images.unsplash.com/photo-1583391733956-6c78276477e2?auto=format&fit=crop&w=600&q=80`
          }
          alt={product.name}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
        />

        {/* Top-left Style Code Tag */}
        <span className="absolute top-3 left-3 bg-white/90 backdrop-blur-sm text-gray-900 font-extrabold text-[11px] px-2.5 py-1 rounded-md shadow-sm">
          {product.styleCode}
        </span>

        {/* Top-right Season Badge */}
        <span className="absolute top-3 right-3 bg-[#FF3F6C] text-white font-bold text-[10px] px-2.5 py-1 rounded-full">
          {product.season || 'FEST26'}
        </span>

        {/* Hover Quick-Action Bar */}
        <div className="absolute inset-x-3 bottom-3 bg-white/95 backdrop-blur-sm text-[#FF3F6C] font-extrabold text-xs py-2.5 rounded-xl text-center shadow-md opacity-0 group-hover:opacity-100 transition-opacity">
          Check Size Matrix Across 7 Sites →
        </div>
      </div>

      {/* Bottom Product Info & Color Dots (Matches your uploaded template) */}
      <div className="p-4 flex-1 flex flex-col justify-between">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
            {product.category}
          </div>
          <h3 className="font-bold text-gray-900 text-sm mt-0.5 line-clamp-1 group-hover:text-[#FF3F6C] transition">
            {product.name}
          </h3>
          <div className="font-extrabold text-gray-900 text-base mt-1">
            ₹{product.mrp.toLocaleString('en-IN')}
          </div>
        </div>

        {/* Interactive Color Swatch Dots (Just like the 3 dots under each card in your image) */}
        <div className="flex items-center justify-between mt-3 pt-2 border-t border-gray-50">
          <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
            {colours.map((clr) => (
              <button
                key={clr}
                onClick={() => setActiveColour(clr)}
                title={`Shade: ${clr}`}
                style={{ backgroundColor: getSwatchColor(clr) }}
                className={`w-4 h-4 rounded-full border transition ${
                  activeColour === clr ? 'ring-2 ring-offset-1 ring-[#FF3F6C] scale-110' : 'border-gray-300'
                }`}
              />
            ))}
          </div>
          <span className="text-[11px] font-semibold text-gray-500">{activeColour}</span>
        </div>
      </div>
    </div>
  );
};