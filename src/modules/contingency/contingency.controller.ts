import { Controller, Get, Param, ParseUUIDPipe, Req, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { ContingencyService } from './application/use-cases/contingency.service';
import type { ContingencyLinksResponse } from './application/use-cases/contingency.service';

interface JwtPayload {
  sub?: string;
  projectName?: string;
}

@Controller('channels')
export class ContingencyController {
  constructor(private readonly contingencyService: ContingencyService) {}

  private getCompanyId(req: Request): string {
    const payload = (req as Request & { jwtPayload?: JwtPayload }).jwtPayload;
    const companyId = payload?.sub ?? payload?.projectName;
    if (!companyId) {
      throw new UnauthorizedException('Token debe incluir sub o projectName');
    }
    return companyId;
  }

  @Get(':id/contingency-links')
  async getContingencyLinks(
    @Param('id', ParseUUIDPipe) channelId: string,
    @Req() req: Request,
  ): Promise<ContingencyLinksResponse> {
    const companyId = this.getCompanyId(req);
    return this.contingencyService.generateLinks(channelId, companyId);
  }
}
