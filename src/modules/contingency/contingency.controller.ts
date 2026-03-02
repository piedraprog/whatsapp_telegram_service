import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ContingencyService } from './application/use-cases/contingency.service';
import type { ContingencyLinksResponse } from './application/use-cases/contingency.service';

@Controller('channels')
export class ContingencyController {
  constructor(private readonly contingencyService: ContingencyService) {}

  @Get(':id/contingency-links')
  async getContingencyLinks(
    @Param('id', ParseUUIDPipe) channelId: string,
    @Query('companyId', ParseUUIDPipe) companyId: string,
  ): Promise<ContingencyLinksResponse> {
    return this.contingencyService.generateLinks(channelId, companyId);
  }
}
