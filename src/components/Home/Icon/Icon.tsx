import styles from "./Icon.module.css";
import { Image } from "../../../ui/Image";

export interface IconProps {
  /** Text */
  financialDataIs: string;
}

export function Icon(props: IconProps) {
  return (
    <div className={styles.icon38}>
      <div className={styles.lG}>
        <div className={styles.icon39}>
          <div className={styles.icon40}>
            <div className={styles.icon41}>
              <Image
                className={styles.icon42}
                src={"/assets/59eNALHIwT6GZ6JhLrrkTHE0f7Y-f740bcf107.svg"}
                alt={"Icon"}
                width={10}
                height={10}
              />
            </div>
          </div>
        </div>
        <div className={styles.defaultText}>
          <p className={styles.financialDataIs} dir={"auto"}>
            {props.financialDataIs}
          </p>
        </div>
      </div>
    </div>
  );
}
