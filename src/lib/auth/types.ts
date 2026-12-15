export type SessionRole = "admin" | "user";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  imageUrl: string | null;
  role: SessionRole;
};
