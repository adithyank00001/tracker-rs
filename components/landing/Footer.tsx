import { RevealOnScroll } from "@/components/RevealOnScroll";

export function Footer() {
  return (
    <footer className="border-t border-border bg-muted/30">
      <div className="container mx-auto px-4 py-8">
        <RevealOnScroll once delay={40} disableAnimation>
          <p className="text-center text-sm text-muted-foreground">
            © 2026 LeadRabbit. Built for SaaS founders who move fast. 🐰⚡
          </p>
        </RevealOnScroll>
      </div>
    </footer>
  );
}
