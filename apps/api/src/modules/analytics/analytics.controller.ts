import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import type { ProductDetails, ProductRow, Signal, Summary, TimePoint } from '@expim/contracts';
import { parseOrBadRequest, periodQuery } from '../../common/period.js';
import { AnalyticsService } from './analytics.service.js';

@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('summary')
  summary(@Query() query: unknown): Promise<Summary> {
    return this.analytics.summary(parseOrBadRequest(periodQuery, query));
  }

  @Get('timeseries')
  timeseries(@Query() query: unknown): Promise<TimePoint[]> {
    return this.analytics.timeseries(parseOrBadRequest(periodQuery, query));
  }

  @Get('products')
  products(@Query() query: unknown): Promise<ProductRow[]> {
    return this.analytics.products(parseOrBadRequest(periodQuery, query));
  }

  @Get('products/:id')
  product(@Param('id', ParseIntPipe) id: number, @Query() query: unknown): Promise<ProductDetails> {
    return this.analytics.product(id, parseOrBadRequest(periodQuery, query));
  }

  @Get('signals')
  signals(@Query() query: unknown): Promise<Signal[]> {
    return this.analytics.signals(parseOrBadRequest(periodQuery, query));
  }
}
