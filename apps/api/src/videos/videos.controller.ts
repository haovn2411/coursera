import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ActorRequest, JwtGuard, OptionalJwtGuard } from '../auth/guards';
import { VideoOrderDto } from '../courses/dto';
import { UploadIntentDto } from './dto';
import { VideosService } from './videos.service';
@Controller()
export class VideosController {
  constructor(private readonly videos: VideosService) {}
  @Post('courses/:id/videos/upload-intent') @UseGuards(JwtGuard) intent(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: ActorRequest,
    @Body() input: UploadIntentDto,
  ) {
    return this.videos.createIntent(req.user!.id, id, input);
  }
  @Post('videos/:id/complete') @HttpCode(200) @UseGuards(JwtGuard) complete(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: ActorRequest,
  ) {
    return this.videos.complete(req.user!.id, id);
  }
  @Get('videos/:id/playback') @UseGuards(OptionalJwtGuard) playback(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: ActorRequest,
  ) {
    return this.videos.playback(id, req.user?.id);
  }
  @Put('courses/:id/video-order') @UseGuards(JwtGuard) reorder(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: ActorRequest,
    @Body() input: VideoOrderDto,
  ) {
    return this.videos.reorder(req.user!.id, id, input.videoIds);
  }
  @Delete('videos/:id') @HttpCode(204) @UseGuards(JwtGuard) remove(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: ActorRequest,
  ) {
    return this.videos.remove(req.user!.id, id);
  }
}
