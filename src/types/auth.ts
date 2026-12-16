export type UserRole = 'owner' | 'accountant' | 'admin';

export type AuthMode = 'login' | 'signup' | 'forgot';

export interface PublicUser {
  id: string;
  fullName: string;
  businessName: string;
  identifier: string;
  role: UserRole;
  provider: 'local' | 'google' | 'microsoft' | 'firebase';
}

export interface OAuthConfig {
  googleConfigured: boolean;
  microsoftConfigured: boolean;
  firebaseGoogleEnabled?: boolean;
  firebaseEmailAuthEnabled?: boolean;
  googleRedirectUri: string;
  microsoftRedirectUri: string;
}
