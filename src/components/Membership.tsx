import { useEffect, useState } from "react";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Typography } from "@mui/material";

type Plan = { sku: string; priceCents: number };
type Order = Plan & { id: string };
const storageKey = "bingebox.demo.order";

// Keep saved orders and in-flight retry IDs across the rename.
function readOrderId(key: string) {
  const current = localStorage.getItem(key);
  if (current) return current;
  const previousKey = key.replace(storageKey, "showshelf.demo.order");
  const previous = localStorage.getItem(previousKey);
  if (previous) {
    localStorage.setItem(key, previous);
    localStorage.removeItem(previousKey);
  }
  return previous;
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch("/api/" + path, options);
  if (!response.ok) throw new Error("Membership service unavailable");
  return response.json();
}

// The lab load balancer uses HTTP, where crypto.randomUUID is unavailable.
function newId() {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const n = crypto.getRandomValues(new Uint8Array(1))[0];
    return (c === "x" ? n & 15 : (n & 3) | 8).toString(16);
  });
}

export default function Membership({ onClose }: { onClose: () => void }) {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [order, setOrder] = useState<Order>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const catalog = await request<Plan[]>("plans");
        const id = readOrderId(storageKey);
        const saved = id ? await fetch("/api/orders/" + id) : null;
        if (saved && !saved.ok && saved.status !== 404) throw new Error();
        const current = saved?.ok ? await saved.json() : undefined;
        if (active) {
          setPlans(catalog);
          setOrder(current);
        }
      } catch {
        if (active) setError("Could not load membership. Close and try again.");
      } finally {
        if (active) setBusy(false);
      }
    }
    load();
    return () => { active = false; };
  }, []);

  async function choose(sku: string) {
    setBusy(true);
    setError("");
    try {
      const key = storageKey + ".pending." + sku;
      const id = readOrderId(key) || newId();
      localStorage.setItem(key, id);
      const result = await request<Order>("orders/" + id, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sku }),
      });
      localStorage.setItem(storageKey, result.id);
      localStorage.removeItem(key);
      setOrder(result);
    } catch {
      setError("Could not confirm your plan. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="xs">
      <DialogTitle>Membership</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          <Typography>Choose a demo plan. You won't be charged.</Typography>
          {error && <Alert severity="error">{error}</Alert>}
          {busy && <Typography role="status">Please wait...</Typography>}
          {plans.map(({ sku, priceCents }) => (
            <Button key={sku} variant="outlined" color="inherit"
              disabled={busy || order?.sku === sku} onClick={() => choose(sku)}>
              {sku} / INR {priceCents / 100} per month {order?.sku === sku && "(current)"}
            </Button>
          ))}
        </Stack>
      </DialogContent>
      <DialogActions><Button color="inherit" onClick={onClose}>Close</Button></DialogActions>
    </Dialog>
  );
}
