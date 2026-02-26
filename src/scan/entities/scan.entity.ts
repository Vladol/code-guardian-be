import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Vulnerability } from './vulnerability.entity';
import { ScanCheck } from './scan-check.entity';

export enum ScanStatus {
  Queued = 'Queued',
  Scanning = 'Scanning',
  Finished = 'Finished',
  Failed = 'Failed',
}

@Entity()
@Index('idx_scan_active_url', ['repositoryUrl'], {
  unique: true,
  where: `"status" IN ('Queued', 'Scanning')`,
})
export class Scan {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  repositoryUrl: string;

  @Column({ type: 'varchar', default: ScanStatus.Queued })
  status: ScanStatus;

  @Column({ nullable: true })
  errorMessage?: string | null;

  @Column({ nullable: true })
  startedAt?: Date | null;

  @Column({ nullable: true })
  completedAt?: Date | null;

  @Column({ type: 'integer', nullable: true })
  durationMs?: number | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @OneToMany(() => Vulnerability, (vulnerability) => vulnerability.scan, {
    cascade: false,
    eager: false,
  })
  vulnerabilities?: Vulnerability[];

  @OneToMany(() => ScanCheck, (check) => check.scan, {
    cascade: false,
    eager: false,
  })
  checks?: ScanCheck[];
}
