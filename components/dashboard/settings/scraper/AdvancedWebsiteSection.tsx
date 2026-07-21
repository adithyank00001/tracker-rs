"use client"

import { WebsiteAnalyzerForm } from "@/components/onboarding/WebsiteAnalyzerForm"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"

interface AdvancedWebsiteSectionProps {
  initialWebsiteUrl: string
  initialProductDescription: string
  onChange: (data: { websiteUrl: string; description: string }) => void
}

export function AdvancedWebsiteSection({
  initialWebsiteUrl,
  initialProductDescription,
  onChange,
}: AdvancedWebsiteSectionProps) {
  return (
    <Accordion type="single" collapsible className="w-full">
      <AccordionItem value="advanced">
        <AccordionTrigger>Advanced</AccordionTrigger>
        <AccordionContent>
          <WebsiteAnalyzerForm
            initialWebsiteUrl={initialWebsiteUrl}
            initialDescription={initialProductDescription}
            onChange={onChange}
          />
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  )
}
