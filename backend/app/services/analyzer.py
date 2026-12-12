import io
import numpy as np
import pandas as pd


def analyze_file(file_bytes: bytes, filename: str) -> dict:
    lower_name = filename.lower()
    if lower_name.endswith(".csv"):
        df = pd.read_csv(io.BytesIO(file_bytes))
    elif lower_name.endswith((".xlsx", ".xls")):
        df = pd.read_excel(io.BytesIO(file_bytes))
    else:
        raise ValueError("Unsupported file format. Please upload a .csv or .xlsx file.")

    row_count, col_count = df.shape
    duplicate_rows = int(df.duplicated().sum())

    columns_summary = []
    for col in df.columns:
        series = df[col]
        col_info = {
            "name": str(col),
            "dtype": str(series.dtype),
            "missing_count": int(series.isna().sum()),
            "missing_pct": round(float(series.isna().mean() * 100), 2),
            "unique_count": int(series.nunique(dropna=True)),
        }

        if pd.api.types.is_numeric_dtype(series):
            clean_series = series.dropna()
            if not clean_series.empty:
                q1 = float(clean_series.quantile(0.25))
                q3 = float(clean_series.quantile(0.75))
                iqr = q3 - q1
                outliers = clean_series[
                    (clean_series < (q1 - 1.5 * iqr)) | (clean_series > (q3 + 1.5 * iqr))
                ]
                col_info["stats"] = {
                    "min": round(float(clean_series.min()), 4),
                    "max": round(float(clean_series.max()), 4),
                    "mean": round(float(clean_series.mean()), 4),
                    "median": round(float(clean_series.median()), 4),
                    "std": (
                        round(float(clean_series.std()), 4)
                        if len(clean_series) > 1
                        else 0.0
                    ),
                    "outlier_count": int(len(outliers)),
                }

        columns_summary.append(col_info)

    preview_rows = df.head(5).replace({np.nan: None}).to_dict(orient="records")

    return {
        "filename": filename,
        "overview": {
            "rows": row_count,
            "columns": col_count,
            "duplicate_rows": duplicate_rows,
        },
        "columns": columns_summary,
        "preview": preview_rows,
    }


def compare_profiles(previous_profile: dict, current_profile: dict) -> dict:
    prev_overview = previous_profile.get("overview", {})
    curr_overview = current_profile.get("overview", {})

    prev_cols = {c["name"]: c for c in previous_profile.get("columns", [])}
    curr_cols = {c["name"]: c for c in current_profile.get("columns", [])}

    prev_missing = sum(c.get("missing_count", 0) for c in prev_cols.values())
    curr_missing = sum(c.get("missing_count", 0) for c in curr_cols.values())

    prev_outliers = sum(
        c.get("stats", {}).get("outlier_count", 0) for c in prev_cols.values()
    )
    curr_outliers = sum(
        c.get("stats", {}).get("outlier_count", 0) for c in curr_cols.values()
    )

    prev_dups = prev_overview.get("duplicate_rows", 0)
    curr_dups = curr_overview.get("duplicate_rows", 0)

    prev_rows = prev_overview.get("rows", 0)
    curr_rows = curr_overview.get("rows", 0)

    prev_cols_count = prev_overview.get("columns", 0)
    curr_cols_count = curr_overview.get("columns", 0)

    improvements = {
        "rows_delta": curr_rows - prev_rows,
        "columns_delta": curr_cols_count - prev_cols_count,
        "missing_values_delta": curr_missing - prev_missing,
        "missing_values_reduced_by": max(0, prev_missing - curr_missing),
        "duplicate_rows_delta": curr_dups - prev_dups,
        "duplicate_rows_reduced_by": max(0, prev_dups - curr_dups),
        "outliers_delta": curr_outliers - prev_outliers,
        "outliers_reduced_by": max(0, prev_outliers - curr_outliers),
    }

    all_col_names = list(dict.fromkeys([*prev_cols.keys(), *curr_cols.keys()]))
    column_diffs = []

    for col_name in all_col_names:
        p_col = prev_cols.get(col_name)
        c_col = curr_cols.get(col_name)

        if p_col and not c_col:
            column_diffs.append({"column": col_name, "status": "removed"})
            continue
        if c_col and not p_col:
            column_diffs.append({"column": col_name, "status": "added"})
            continue

        p_missing = p_col.get("missing_count", 0)
        c_missing = c_col.get("missing_count", 0)
        p_out = p_col.get("stats", {}).get("outlier_count", 0)
        c_out = c_col.get("stats", {}).get("outlier_count", 0)

        diff_entry = {
            "column": col_name,
            "status": "unchanged_schema",
            "dtype_changed": p_col.get("dtype") != c_col.get("dtype"),
            "missing_delta": c_missing - p_missing,
            "outlier_delta": c_out - p_out,
        }

        if "stats" in p_col and "stats" in c_col:
            diff_entry["mean_delta"] = round(
                c_col["stats"]["mean"] - p_col["stats"]["mean"], 4
            )
            diff_entry["median_delta"] = round(
                c_col["stats"]["median"] - p_col["stats"]["median"], 4
            )

        column_diffs.append(diff_entry)

    return {
        "improvements": improvements,
        "column_diffs": column_diffs,
    }