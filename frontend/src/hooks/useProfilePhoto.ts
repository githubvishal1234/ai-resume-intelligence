import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/services/apiClient";

const PHOTO = "/account/photo";
const key = ["account", "photo"] as const;

/** An object URL for the signed-in user's photo, or null when none is uploaded. */
async function fetchPhoto(): Promise<string | null> {
  const response = await fetch(`/api/v1${PHOTO}`, { credentials: "include" });
  if (response.status === 204) return null; // no photo uploaded
  if (!response.ok) throw new Error("Could not load the photo.");
  return URL.createObjectURL(await response.blob());
}

/**
 * The user's photo as an object URL (null when there is none). Every component shares the one in
 * the query cache, so none may revoke it: a photo is small, and goes with the tab.
 */
export function useProfilePhoto() {
  const photo = useQuery({ queryKey: key, queryFn: fetchPhoto, staleTime: Infinity });
  return { url: photo.data ?? null, isPending: photo.isPending };
}

export function useUploadPhoto() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return api.put<void>(PHOTO, form);
    },
    onSuccess: () => client.invalidateQueries({ queryKey: key }),
  });
}

export function useRemovePhoto() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api.delete<void>(PHOTO),
    onSuccess: () => client.setQueryData(key, null),
  });
}
