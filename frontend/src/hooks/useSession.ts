import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { clearAllDrafts } from "@/lib/draftStorage";
import { ApiError } from "@/services/apiClient";
import { authService, type LoginInput, type RegisterInput, type ResetConfirmInput, type SessionInfo, type RecruiterRegisterInput, type ClientRegisterInput, type TeamRegisterInput } from "@/services/authService";

export const SESSION_KEY = ["session"] as const;

/** `data === null` means "not signed in" (a normal state, not an error). */
export function useSession() {
  return useQuery<SessionInfo | null>({
    queryKey: SESSION_KEY,
    queryFn: async () => {
      try {
        return await authService.me();
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
    staleTime: 5 * 60_000,
    retry: false,
  });
}

export function useLogin() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: LoginInput) => authService.login(input),
    onSuccess: (session) => client.setQueryData(SESSION_KEY, session),
  });
}

export function useRegister() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: RegisterInput) => authService.register(input),
    onSuccess: (session) => client.setQueryData(SESSION_KEY, session),
  });
}

export function useRegisterRecruiter() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: RecruiterRegisterInput) => authService.registerRecruiter(input),
    onSuccess: (session) => client.setQueryData(SESSION_KEY, session),
  });
}

export function useRegisterClient() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: ClientRegisterInput) => authService.registerClient(input),
    onSuccess: (session) => client.setQueryData(SESSION_KEY, session),
  });
}

export function useRegisterTeam() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: TeamRegisterInput) => authService.registerTeam(input),
    onSuccess: (session) => client.setQueryData(SESSION_KEY, session),
  });
}

export function signOutLocally(client: ReturnType<typeof useQueryClient>) {
  // Mark the session as signed out, then drop every other cached user-specific query.
  // (clear() would also remove the session query and make mounted guards refetch /auth/me.)
  void client.cancelQueries({ queryKey: SESSION_KEY });
  client.setQueryData(SESSION_KEY, null);
  client.removeQueries({ predicate: (query) => query.queryKey[0] !== SESSION_KEY[0] });
  clearAllDrafts();
}

export function useLogout() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => authService.logout(),
    // Only show "signed out" once the server confirmed it (or the session was already gone);
    // otherwise the server session would stay valid while the UI claims it ended.
    onSuccess: () => signOutLocally(client),
    onError: (error) => {
      if (error instanceof ApiError && error.status === 401) signOutLocally(client);
    },
  });
}

export function useAuthOptions() {
  return useQuery({ queryKey: ["auth-options"], queryFn: authService.options, staleTime: 5 * 60_000, retry: false });
}

export function useRequestReset() {
  return useMutation({ mutationFn: (email: string) => authService.requestReset(email) });
}

export function useConfirmReset() {
  return useMutation({ mutationFn: (input: ResetConfirmInput) => authService.confirmReset(input) });
}
