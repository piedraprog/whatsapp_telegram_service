import { IsIn } from 'class-validator';

export class UpdateJobStatusDto {
  @IsIn(['MANUALLY_SENT'])
  status: 'MANUALLY_SENT';
}
