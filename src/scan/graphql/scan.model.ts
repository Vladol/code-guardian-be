import { Field, ID, Int, ObjectType } from '@nestjs/graphql';

@ObjectType()
export class VulnerabilityModel {
  @Field()
  vulnerabilityId: string;

  @Field()
  pkgName: string;

  @Field()
  installedVersion: string;

  @Field({ nullable: true })
  fixedVersion?: string;

  @Field()
  severity: string;

  @Field()
  title: string;

  @Field({ nullable: true })
  description?: string;

  @Field()
  target: string;
}

@ObjectType()
export class ScanModel {
  @Field(() => ID)
  id: string;

  @Field()
  repositoryUrl: string;

  @Field()
  status: string;

  @Field({ nullable: true })
  errorMessage?: string;

  @Field()
  createdAt: Date;

  @Field()
  updatedAt: Date;

  @Field({ nullable: true })
  startedAt?: Date;

  @Field({ nullable: true })
  completedAt?: Date;

  @Field(() => Int, { nullable: true })
  durationMs?: number;

  @Field(() => [VulnerabilityModel], { nullable: true })
  vulnerabilities?: VulnerabilityModel[];
}

@ObjectType()
export class ScansListModel {
  @Field(() => [ScanModel])
  items: ScanModel[];

  @Field(() => Int)
  total: number;
}
