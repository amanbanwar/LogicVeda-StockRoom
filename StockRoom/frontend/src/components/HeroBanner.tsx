// export function HeroBanner() {
//   return (
//     <section className="hero-banner" aria-labelledby="hero-title">
//       <div className="hero-copy">
//         <span className="eyebrow hero-eyebrow"><span className="eyebrow-dot" /> THE NEW SEASON, SOFTLY</span>
//         <h1 id="hero-title">A little more<br />you, every day.</h1>
//         <p>Easy pieces, considered details. Meet the new edit that makes getting dressed feel like the best part.</p>
//         <a className="hero-cta" href="#catalog">
//           Explore the edit
//           <span aria-hidden="true">↗</span>
//         </a>
//         <div className="hero-note">
//           <span className="hero-note-line" />
//           <span>Thoughtfully picked in Indore</span>
//         </div>
//       </div>
//       <div className="hero-art" role="img" aria-label="New-season fashion collection">
//         <div className="hero-photo hero-photo-main">
//           <img
//             src="https://images.unsplash.com/photo-1539109136881-3be0616acf4b?auto=format&fit=crop&w=1300&q=90"
//             alt="Model wearing a flowing neutral outfit"
//           />
//         </div>
//         <div className="hero-photo hero-photo-detail">
//           <img
//             src="https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=700&q=85"
//             alt="Friends enjoying a sunny afternoon"
//           />
//         </div>
//         <div className="hero-sticker">
//           <span>THE</span>
//           <strong>soft<br />side</strong>
//           <span>OF STYLE</span>
//         </div>
//         <span className="hero-image-caption">SS / 26 — THE FEEL-GOOD EDIT</span>
//       </div>
//       <span className="hero-side-note">GOOD DAYS START HERE · GOOD DAYS START HERE ·</span>
//     </section>
//   );
// }

import React from 'react';

export const HeroBanner: React.FC = () => {
  return (
    <section className="relative bg-gradient-to-r from-[#FF3F6C] via-[#FF5E62] to-[#FF905A] text-white overflow-hidden">
      {/* Subtle decorative circles in background */}
      <div className="max-w-7xl mx-auto px-6 py-12 flex flex-col md:flex-row items-center justify-between">
        <div>
          {/* Breadcrumb matching your uploaded image ("Home > Shop") */}
          <div className="text-xs uppercase tracking-widest text-pink-100 font-semibold mb-2">
            Indore Retail Network &nbsp;&gt;&nbsp; Live Stock Catalog
          </div>
          <h1 className="text-4xl md:text-5xl font-black tracking-tight">
            Kashvi Festive &amp; Ethnic Collection
          </h1>
          <p className="text-pink-100 mt-2 text-sm md:text-base max-w-xl">
            Real-time size &amp; shade availability across Palda Godown, 5 Indore Stores, and Dewas Naka Outlet.
          </p>
        </div>

        {/* Quick Site Legend Pill Box */}
        <div className="mt-6 md:mt-0 bg-white/15 backdrop-blur-md border border-white/25 rounded-2xl p-4 text-xs space-y-1.5">
          <div className="font-bold uppercase tracking-wider text-amber-200">7 Connected Sites</div>
          <div>• <strong>GDN:</strong> Palda Godown</div>
          <div>• <strong>S1–S5:</strong> Vijay Nagar, MG Rd, Sapna Sangeeta, Bhawarkua, Palasia</div>
          <div>• <strong>OUT:</strong> Dewas Naka Outlet</div>
        </div>
      </div>
    </section>
  );
};