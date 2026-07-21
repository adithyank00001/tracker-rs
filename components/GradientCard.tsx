import React from "react";
import { Check } from "lucide-react";
import type { CardData } from "@/types";

interface GradientCardProps {
  data: CardData;
}

export const GradientCard: React.FC<GradientCardProps> = ({ data }) => {
  const { title, icon: Icon, features, blobColor, blobPositionClass } = data;

  return (
    <div className="group relative w-full h-full">
      {/* 
        Container 
        - Dark background (#0f0f10)
        - Rounded corners
        - Thin border
        - Overflow hidden to clip the gradient blur
      */}
      <div className="relative h-full overflow-hidden rounded-xl bg-[#0f0f10] border border-white/10 p-8 flex flex-col transition-transform duration-300 hover:-translate-y-1">
        {/* 
           Dynamic Gradient Glow Effect 
           - Uses props for position and color
        */}
        <div
          className={`absolute w-64 h-64 rounded-full opacity-30 blur-[80px] pointer-events-none transition-all duration-500 group-hover:opacity-50 ${blobPositionClass}`}
          style={{ backgroundColor: blobColor }}
        />

        {/* Secondary subtle glow for extra depth - centered/offset opposite to main if possible, or just fixed relative to main */}
        <div
          className={`absolute w-40 h-40 rounded-full opacity-10 blur-[60px] pointer-events-none mix-blend-screen transition-opacity duration-500 ${blobPositionClass.includes("bottom") ? "top-0 right-0" : "bottom-0 left-0"}`}
          style={{ backgroundColor: blobColor }}
        />

        {/* Header Section */}
        <div className="relative z-10 flex items-center gap-3 mb-8">
          <div className="p-2 rounded-xl bg-white/5 border border-white/10 backdrop-blur-sm shadow-sm">
            <Icon className="w-6 h-6 text-white" />
          </div>
          <h3 className="text-2xl font-medium text-white tracking-tight">
            {title}
          </h3>
        </div>

        {/* Features List */}
        <ul className="relative z-10 flex flex-col gap-4 flex-grow">
          {features.map((feature, idx) => (
            <li
              key={idx}
              className="flex items-start gap-3 text-sm md:text-base text-gray-300 font-light leading-relaxed"
            >
              <Check
                className="w-5 h-5 min-w-[1.25rem] text-white mt-0.5"
                strokeWidth={2.5}
              />
              <span>{feature.text}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};
