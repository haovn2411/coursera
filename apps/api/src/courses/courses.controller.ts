import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ActorRequest, JwtGuard, OptionalJwtGuard } from '../auth/guards';
import { CoursesService } from './courses.service';
import { CourseInputDto, ListDto, UpdateCourseDto } from './dto';
@Controller('courses')
export class CoursesController {
  constructor(private readonly courses: CoursesService) {}
  @Get() list(@Query() input: ListDto) {
    return this.courses.list(input);
  }
  @Get(':id') @UseGuards(OptionalJwtGuard) get(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: ActorRequest,
  ) {
    return this.courses.get(id, req.user?.id);
  }
  @Post() @UseGuards(JwtGuard) create(@Req() req: ActorRequest, @Body() input: CourseInputDto) {
    return this.courses.create(req.user!.id, input);
  }
  @Patch(':id') @UseGuards(JwtGuard) update(
    @Req() req: ActorRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() input: UpdateCourseDto,
  ) {
    return this.courses.update(req.user!.id, id, input);
  }
  @Delete(':id') @HttpCode(204) @UseGuards(JwtGuard) remove(
    @Req() req: ActorRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.courses.remove(req.user!.id, id);
  }
  @Post(':id/publish') @HttpCode(200) @UseGuards(JwtGuard) publish(
    @Req() req: ActorRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.courses.setPublished(req.user!.id, id, true);
  }
  @Post(':id/unpublish') @HttpCode(200) @UseGuards(JwtGuard) unpublish(
    @Req() req: ActorRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.courses.setPublished(req.user!.id, id, false);
  }
}
