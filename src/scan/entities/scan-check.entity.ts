import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Scan } from './scan.entity';
import { Finding } from './finding.entity';

export enum CheckStatus {
  Pending = 'Pending',
  Running = 'Running',
  Finished = 'Finished',
  Failed = 'Failed',
}

@Entity()
export class ScanCheck {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  providerName: string;

  @Column({ type: 'varchar', default: CheckStatus.Pending })
  status: CheckStatus;

  @Column({ nullable: true })
  errorMessage?: string | null;

  @Column({ nullable: true })
  startedAt?: Date | null;

  @Column({ nullable: true })
  completedAt?: Date | null;

  @Column({ type: 'integer', nullable: true })
  durationMs?: number | null;

  @Column()
  @Index()
  scanId: string;

  @ManyToOne(() => Scan, (scan) => scan.checks, { onDelete: 'CASCADE' })
  scan: Scan;

  @OneToMany(() => Finding, (finding) => finding.scanCheck, {
    cascade: false,
    eager: false,
  })
  findings?: Finding[];

  @CreateDateColumn()
  createdAt: Date;
}
