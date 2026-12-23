import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import type { ImportRunView } from '@expim/contracts';
import { ImportService } from './import.service.js';

@Controller('imports')
export class ImportController {
  constructor(private readonly imports: ImportService) {}

  @Get()
  history(): Promise<ImportRunView[]> {
    return this.imports.history();
  }

  @Post()
  @HttpCode(200)
  run(): Promise<ImportRunView[]> {
    return this.imports.importAll();
  }
}
