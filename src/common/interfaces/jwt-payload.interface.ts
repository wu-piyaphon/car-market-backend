export interface JwtPayload {
  id: string;
  email: string;
  type?: 'refresh';
  /** User.tokenVersion when a refresh token was issued */
  ver?: number;
}
