import {
  Column,
  Entity,
  Index,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { ScanCheck } from './scan-check.entity';

@Entity()
export class Finding {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  findingId: string;

  @Column()
  findingType: string;

  @Column()
  severity: string;

  @Column({ length: 500 })
  title: string;

  @Column({ type: 'text', nullable: true })
  description?: string | null;

  @Column()
  target: string;

  @Column()
  providerName: string;

  @Column({ type: 'jsonb', default: '{}' })
  metadata: Record<string, unknown>;

  @Column()
  @Index()
  scanCheckId: string;

  @ManyToOne(() => ScanCheck, (check) => check.findings, {
    onDelete: 'CASCADE',
  })
  scanCheck: ScanCheck;

  @Column()
  @Index()
  scanId: string;
}
