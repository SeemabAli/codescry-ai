export type UserPreferences = {
  seniorExplanations: boolean;
  synthesizeCodeFixes: boolean;
};

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  avatar?: string;
  preferences?: UserPreferences;
};

export type UpdateProfilePayload = {
  name?: string;
  preferences?: Partial<UserPreferences>;
};

export type AuthResponse = {
  success: boolean;
  message: string;
  user: AuthUser;
};

export type RegisterPayload = {
  name: string;
  email: string;
  password: string;
};

export type LoginPayload = {
  email: string;
  password: string;
};

export type CurrentUserResponse = {
  success: boolean;
  user: AuthUser;
};