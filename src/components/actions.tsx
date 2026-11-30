import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { copyText } from "@/lib";

type ButtonProps = React.ComponentProps<typeof Button>;

/** Copies `value`; the icon blurs from copy to check so the swap reads as one object. */
export function CopyButton({
  value,
  message,
  children,
  ...props
}: ButtonProps & { value: string; message?: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  return (
    <Button
      {...props}
      onClick={async (e) => {
        props.onClick?.(e);
        if (!(await copyText(value))) {
          toast.error("Couldn't copy. Select the text and copy it instead.");
          return;
        }
        setCopied(true);
        if (message) toast(message);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setCopied(false), 1400);
      }}
    >
      <span className="relative size-4" aria-hidden>
        <Copy className="icon-swap absolute inset-0 size-4" data-hidden={copied} />
        <Check className="icon-swap absolute inset-0 size-4" data-hidden={!copied} />
      </span>
      {children}
    </Button>
  );
}

/** Icon-only button with a tooltip that also serves as its accessible name. */
export function IconButton({
  label,
  shortcut,
  children,
  ...props
}: ButtonProps & { label: string; shortcut?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={label} {...props}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        {label}
        {shortcut && <span className="ml-2 font-mono opacity-60">{shortcut}</span>}
      </TooltipContent>
    </Tooltip>
  );
}
