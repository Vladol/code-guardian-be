import { IsNotEmpty, IsUrl, Matches } from 'class-validator';
import { GITHUB_REPO_URL_REGEX } from '../constants';

export class CreateScanDto {
  @IsNotEmpty()
  @IsUrl({ protocols: ['https'], require_tld: true })
  @Matches(GITHUB_REPO_URL_REGEX, {
    message: 'Only GitHub repository URLs are allowed',
  })
  repositoryUrl: string;
}
