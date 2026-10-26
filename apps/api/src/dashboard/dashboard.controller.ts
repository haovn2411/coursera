import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { ActorRequest, JwtGuard } from '../auth/guards';
import { CoursesService } from '../courses/courses.service';
import { ListDto } from '../courses/dto';
import { DashboardService } from './dashboard.service';
@Controller('dashboard')
@UseGuards(JwtGuard)
export class DashboardController {
  constructor(
    private readonly dashboard: DashboardService,
    private readonly courses: CoursesService,
  ) {}
  @Get() summary(@Req() request: ActorRequest) {
    return this.dashboard.summary(request.user!.id);
  }
  @Get('courses') list(@Req() request: ActorRequest, @Query() input: ListDto) {
    return this.courses.list(input, request.user!.id);
  }
}
