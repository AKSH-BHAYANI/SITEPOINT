export interface HealthResponse {
  status: string;
  service: string;
  version: string;
  phase: string;
  timestamp: string;
  uptimeSeconds: number;
  environment: string;
  system: {
    nodeVersion: string;
    platform: string;
    memoryUsedMb: number;
  };
  database?: {
    provider: string;
    configured: boolean;
    phase?: string;
    schema?: string;
  };
}
