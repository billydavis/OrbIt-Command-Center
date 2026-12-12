import { create } from "zustand";
import { persist } from "zustand/middleware";
import { claudeUsageStatus } from "../lib/tauriCommands";
import type { ClaudeUsageStatus } from "../lib/types";

interface ClaudeUsageState {
  /**
   * Whether the app checks Claude plan usage itself, from the Claude
   * sign-in on this PC (src-tauri/src/claude_usage). On by default; saved.
   */
  checkEnabled: boolean;
  setCheckEnabled: (enabled: boolean) => void;

  /** The checks' latest status; null until first read. Not saved. */
  status: ClaudeUsageStatus | null;
  refreshStatus: () => Promise<void>;
  /** From the `claude-usage://status` event. */
  setStatus: (status: ClaudeUsageStatus) => void;
}

export const useClaudeUsageStore = create<ClaudeUsageState>()(
  persist(
    (set) => ({
      checkEnabled: true,
      setCheckEnabled: (checkEnabled) => set({ checkEnabled }),

      status: null,
      refreshStatus: async () => {
        const status = await claudeUsageStatus();
        set({ status });
      },
      setStatus: (status) => set({ status }),
    }),
    {
      name: "orbit-claude-usage",
      partialize: (s) => ({ checkEnabled: s.checkEnabled }),
    },
  ),
);
