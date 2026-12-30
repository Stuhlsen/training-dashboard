import { useState } from "react";
import type { Result } from "../../api/types";

/** Speichern in einer Maske: sperrt doppeltes Absenden, zeigt den Fehler und
 *  meldet nur bei Erfolg. */
export function useSubmit() {
  const [isPending, setIsPending] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const submit = async (problems: string[], write: () => Promise<Result>, onDone: () => void): Promise<void> => {
    if (isPending) return;
    setErrors(problems);
    if (problems.length > 0) return;
    setIsPending(true);
    const result = await write();
    setIsPending(false);
    if (result.ok) onDone();
    else setErrors([`Das hat nicht geklappt: ${result.error.message}`]);
  };
  return { isPending, errors, setErrors, submit };
}
