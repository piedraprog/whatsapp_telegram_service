import { LogLevel } from '../../../../../shared/enums/log-level.enum';

export interface LogMessage {
  id: number;
  message: string;
  level: LogLevel;
  timestamp: Date;
  metadata?: Record<string, any>;
  recipients: string[];
  sentSuccessfully: boolean;
  errorMessage?: string;
  createdAt: Date;
}
