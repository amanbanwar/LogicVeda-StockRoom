import React from 'react';

interface ChallanProps {
  challanNo: string;
  date: string;
  fromSite: string;
  toSite: string;
  vehicleNo: string;
  lines: Array<{
    styleName: string;
    colour: string;
    S: number;
    M: number;
    L: number;
    XL: number;
    XXL: number;
    total: number;
  }>;
}

export const PrintChallan: React.FC<ChallanProps> = ({
  challanNo,
  date,
  fromSite,
  toSite,
  vehicleNo,
  lines,
}) => {
  return (
    <div className="bg-white p-8 max-w-4xl mx-auto border border-gray-300 text-black print:border-none">
      {/* Letterhead matching KASHVI_document_formats.pdf */}
      <div className="flex justify-between items-start border-b-2 border-black pb-3">
        <div>
          <h1 className="text-2xl font-black tracking-wide">KASHVI APPAREL RETAIL</h1>
          <p className="text-xs">Godown: 27, Palda Industrial Area, Indore 452020 | Tel: 0731-XXXXXXX</p>
          <p className="text-xs font-semibold">GSTIN: 23XXXXX0000X1ZX</p>
        </div>
        {/* Barcode representation of Challan No. */}
        <div className="text-right">
          <div className="font-mono text-xl tracking-widest border border-black px-3 py-1 bg-gray-50">
            *{challanNo}*
          </div>
          <span className="text-[10px] uppercase tracking-wider">Scan at Store Receipt</span>
        </div>
      </div>

      <h2 className="text-center font-bold text-lg underline my-3">STOCK TRANSFER CHALLAN</h2>

      <div className="grid grid-cols-2 gap-2 text-sm mb-4">
        <div><strong>Challan No.:</strong> {challanNo}</div>
        <div><strong>Date:</strong> {date}</div>
        <div><strong>From:</strong> {fromSite}</div>
        <div><strong>To:</strong> {toSite}</div>
        <div><strong>Vehicle No.:</strong> {vehicleNo}</div>
      </div>

      <table className="w-full border-collapse border border-black text-xs">
        <thead>
          <tr className="bg-gray-100">
            <th className="border border-black p-1.5">Sr.</th>
            <th className="border border-black p-1.5 text-left">Style</th>
            <th className="border border-black p-1.5 text-left">Colour</th>
            <th className="border border-black p-1.5">S</th>
            <th className="border border-black p-1.5">M</th>
            <th className="border border-black p-1.5">L</th>
            <th className="border border-black p-1.5">XL</th>
            <th className="border border-black p-1.5">XXL</th>
            <th className="border border-black p-1.5">Total</th>
            <th className="border border-black p-1.5">Recd.</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line, idx) => (
            <tr key={idx}>
              <td className="border border-black p-1.5 text-center">{idx + 1}</td>
              <td className="border border-black p-1.5">{line.styleName}</td>
              <td className="border border-black p-1.5">{line.colour}</td>
              <td className="border border-black p-1.5 text-center">{line.S || ''}</td>
              <td className="border border-black p-1.5 text-center">{line.M || ''}</td>
              <td className="border border-black p-1.5 text-center">{line.L || ''}</td>
              <td className="border border-black p-1.5 text-center">{line.XL || ''}</td>
              <td className="border border-black p-1.5 text-center">{line.XXL || ''}</td>
              <td className="border border-black p-1.5 text-center font-bold">{line.total}</td>
              <td className="border border-black p-1.5"></td>
            </tr>
          ))}
        </tbody>
      </table>

      <p className="text-xs italic mt-3">
        Count pieces, not cartons. Shortage to be written on both copies before the tempo leaves.
      </p>

      <div className="flex justify-between mt-10 pt-4 text-xs font-semibold">
        <div>Dispatched by (name and sign)</div>
        <div>Checked by</div>
        <div>Received by (name, sign and store stamp)</div>
      </div>

      <button
        onClick={() => window.print()}
        className="mt-6 bg-[#FF3F6C] text-white px-5 py-2 rounded-lg font-bold print:hidden"
      >
        Print A4 Challan
      </button>
    </div>
  );
};