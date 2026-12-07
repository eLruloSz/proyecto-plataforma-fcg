/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** URL de la API. Vacía = '/api' (mismo dominio). Ver frontend/.env.example */
  readonly VITE_API_URL?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
