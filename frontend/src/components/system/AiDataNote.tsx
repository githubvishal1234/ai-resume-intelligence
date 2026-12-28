import { Notice } from "@/components/ui/Notice";
import { useCapabilities } from "@/hooks/useCapabilities";

/** Says where someone's text goes, right where it's handed over. Hidden while AI is off. */
export function AiDataNote({ className }: { className?: string }) {
  const { data } = useCapabilities();
  const provider = data?.ai.provider;
  if (!data?.ai.configured || !provider) return null;
  const name = provider.charAt(0).toUpperCase() + provider.slice(1);
  return (
    <Notice tone="info" title={`AI features send text to ${name}`} className={className}>
      When AI is used here, your resume text, the job post and your answers go to {name}. If AI reads a resume you upload or paste, that includes the contact details in it. If it's someone else's resume, get their permission first.
    </Notice>
  );
}
