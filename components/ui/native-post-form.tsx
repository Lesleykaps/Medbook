"use client";

import {
  createContext,
  type ComponentProps,
  type FormEvent,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { Button } from "./foundations";

const Posting = createContext(false);

export function NativePostForm(
  props: Omit<ComponentProps<"form">, "onSubmit" | "method" | "action"> & {
    action: string;
  },
) {
  const submitting = useRef(false);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    const restore = () => {
      submitting.current = false;
      setPending(false);
    };
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);

  function submit(event: FormEvent<HTMLFormElement>) {
    if (submitting.current) {
      event.preventDefault();
      return;
    }

    // Preserve native validation and the first POST, including without JS.
    // The ref blocks a second submit even before React renders the busy state.
    submitting.current = true;
    setPending(true);
  }

  return (
    <Posting.Provider value={pending}>
      <form {...props} method="post" onSubmit={submit} />
    </Posting.Provider>
  );
}

export function NativePostButton({
  children,
  pendingLabel,
}: {
  children: string;
  pendingLabel: string;
}) {
  const pending = useContext(Posting);
  return (
    <Button type="submit" pending={pending}>
      {pending ? pendingLabel : children}
    </Button>
  );
}
